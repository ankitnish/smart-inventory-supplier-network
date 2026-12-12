import {
  beforeAll,
  afterAll,
  describe,
  expect,
  it
} from "vitest";

import { Server } from "http";
import jwt from "jsonwebtoken";

import { createApp } from "../../src/app";
import { prisma } from "../../src/services/prisma";
import { env } from "../../src/config/env";

import {
  makeShop,
  makeSupplier,
  makeProduct,
  makeInventory
} from "./fixtures";

let server: Server;
let baseUrl: string;

function token(userId: string) {
  return jwt.sign(
    {
      sub: userId,
      sessionVersion: 0
    },
    env.JWT_SECRET,
    {
      algorithm: "HS256",
      expiresIn: 3600
    }
  );
}

async function request(
  path: string,
  userId: string,
  body?: object
) {
  return fetch(`${baseUrl}${path}`, {
    method: body ? "POST" : "GET",
    headers: {
      Authorization: `Bearer ${token(userId)}`,
      "Content-Type": "application/json"
    },
    ...(body ? {
      body: JSON.stringify(body)
    } : {})
  });
}

beforeAll(async () => {
  server = createApp().listen(0, "127.0.0.1");

  await new Promise<void>(resolve => {
    server.once("listening", resolve);
  });

  const address = server.address();

  if (!address || typeof address === "string") {
    throw new Error("Test server failed");
  }

  baseUrl = `http://127.0.0.1:${address.port}/api`;
});

afterAll(async () => {
  if (server) {
    await new Promise<void>(resolve => {
      server.close(() => resolve());
    });
  }

  await prisma.$disconnect();
});

describe("Forecasting API security", () => {

  it("rejects unauthenticated requests", async () => {
    const response = await fetch(
      `${baseUrl}/forecasting/products`
    );

    expect(response.status).toBe(401);
  });

  it("rejects supplier access", async () => {
    const { user } = await makeSupplier();

    const response = await request(
      "/forecasting/products",
      user.id
    );

    expect(response.status).toBe(403);
  });

  it("allows active shop owners", async () => {
    const { user } = await makeShop();

    const response = await request(
      "/forecasting/products",
      user.id
    );

    expect(response.status).toBe(200);
  });

  it("rejects unsupported forecast horizons", async () => {
    const { user, shop } = await makeShop();
    const product = await makeProduct();

    await makeInventory(shop.id, product.id, 50);

    const response = await request(
      "/forecasting/generate",
      user.id,
      {
        productId: product.id,
        horizonDays: 365,
        historyDays: 90
      }
    );

    expect(response.status).toBe(400);
  });

  it("rejects invalid history periods", async () => {
    const { user } = await makeShop();
    const product = await makeProduct();

    const response = await request(
      "/forecasting/generate",
      user.id,
      {
        productId: product.id,
        horizonDays: 7,
        historyDays: 1
      }
    );

    expect(response.status).toBe(400);
  });

  it("rejects missing product identifiers", async () => {
    const { user } = await makeShop();

    const response = await request(
      "/forecasting/generate",
      user.id,
      {
        horizonDays: 7
      }
    );

    expect(response.status).toBe(400);
  });
});

describe("Cross-shop data isolation", () => {

  it("prevents forecasting another shop's product", async () => {
    const first = await makeShop();
    const second = await makeShop();

    const product = await makeProduct();

    await makeInventory(
      first.shop.id,
      product.id,
      100
    );

    const response = await request(
      "/forecasting/generate",
      second.user.id,
      {
        productId: product.id,
        horizonDays: 7,
        historyDays: 90
      }
    );

    expect(response.status).toBe(404);
  });

  it("returns only the current shop's forecasting products", async () => {
    const first = await makeShop();
    const second = await makeShop();

    const productA = await makeProduct();
    const productB = await makeProduct();

    await makeInventory(
      first.shop.id,
      productA.id,
      100
    );

    await makeInventory(
      second.shop.id,
      productB.id,
      200
    );

    const response = await request(
      "/forecasting/products",
      first.user.id
    );

    expect(response.status).toBe(200);

    const body = await response.json();
    const result = body.data;

    const products = Array.isArray(result)
      ? result
      : result.items ?? result.products;

    expect(Array.isArray(products)).toBe(true);

    const ids = products.map(
      (item: { productId: string }) => item.productId
    );

    expect(ids).toContain(productA.id);
    expect(ids).not.toContain(productB.id);
  });
});

describe("ML forecasting integration", () => {

  it.each([7, 14, 30])(
    "generates a valid %i-day forecast",
    async (horizonDays) => {

      const { user, shop } = await makeShop();
      const product = await makeProduct();

      await makeInventory(
        shop.id,
        product.id,
        100
      );

      const response = await request(
        "/forecasting/generate",
        user.id,
        {
          productId: product.id,
          horizonDays,
          historyDays: 90
        }
      );

      expect(response.status).toBe(200);

      const body = await response.json();
      const result = body.data;

      expect(result.forecast.horizonDays)
        .toBe(horizonDays);

      expect(result.forecast.points)
        .toHaveLength(horizonDays);

      expect(result.forecast.totalDemand)
         .toBe(0);

      expect(result.hasSalesHistory)
        .toBe(false);

      expect(result.advisoryOnly)
        .toBe(true);

      expect(result.inventory.currentStock)
        .toBe(100);
    }
  );
});