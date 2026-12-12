import crypto from "crypto";
import { beforeAll, afterAll, describe, expect, it } from "vitest";
import { Server } from "http";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";

import { createApp } from "../../src/app";
import { prisma } from "../../src/services/prisma";
import { env } from "../../src/config/env";
import { makeShop, makeSupplier } from "./fixtures";

let server: Server;
let baseUrl: string;

const allowedOrigin = env.CORS_ORIGIN.split(",")[0].trim();

function signToken(
  userId: string,
  sessionVersion = 0,
  expiresIn = 3600
) {
  return jwt.sign(
    {
      sub: userId,
      sessionVersion
    },
    env.JWT_SECRET,
    {
      algorithm: "HS256",
      expiresIn
    }
  );
}

async function request(
  path: string,
  options: RequestInit = {}
) {
  return fetch(`${baseUrl}${path}`, options);
}

function bearer(token: string) {
  return {
    Authorization: `Bearer ${token}`
  };
}

beforeAll(async () => {
  server = createApp().listen(0, "127.0.0.1");

  await new Promise<void>((resolve) => {
    server.once("listening", resolve);
  });

  const address = server.address();

  if (!address || typeof address === "string") {
    throw new Error("Test server failed to start");
  }

  baseUrl = `http://127.0.0.1:${address.port}/api`;
});

afterAll(async () => {
  if (server) {
    await new Promise<void>((resolve, reject) => {
      server.close(error => {
        if (error) reject(error);
        else resolve();
      });
    });
  }

  await prisma.$disconnect();
});

describe("Authentication security", () => {

  it("rejects requests without authentication", async () => {
    const response = await request("/auth/me");

    expect(response.status).toBe(401);
  });

  it("accepts a valid JWT", async () => {
    const { user } = await makeShop();

    const response = await request("/auth/me", {
      headers: bearer(signToken(user.id))
    });

    expect(response.status).toBe(200);
  });

  it("rejects malformed JWT tokens", async () => {
    const response = await request("/auth/me", {
      headers: bearer("invalid-token")
    });

    expect(response.status).toBe(401);
  });

  it("rejects expired JWT tokens", async () => {
    const { user } = await makeShop();

    const response = await request("/auth/me", {
      headers: bearer(signToken(user.id, 0, -60))
    });

    expect(response.status).toBe(401);
  });

  it("rejects tokens signed with another secret", async () => {
    const { user } = await makeShop();

    const token = jwt.sign(
      {
        sub: user.id,
        sessionVersion: 0
      },
      "incorrect-test-secret",
      { expiresIn: 3600 }
    );

    const response = await request("/auth/me", {
      headers: bearer(token)
    });

    expect(response.status).toBe(401);
  });

  it("rejects unsupported JWT algorithms", async () => {
    const { user } = await makeShop();

    const token = jwt.sign(
      {
        sub: user.id,
        sessionVersion: 0
      },
      env.JWT_SECRET,
      {
        algorithm: "HS384",
        expiresIn: 3600
      }
    );

    const response = await request("/auth/me", {
      headers: bearer(token)
    });

    expect(response.status).toBe(401);
  });

  it("rejects tokens without session version", async () => {
    const { user } = await makeShop();

    const token = jwt.sign(
      { sub: user.id },
      env.JWT_SECRET,
      { expiresIn: 3600 }
    );

    const response = await request("/auth/me", {
      headers: bearer(token)
    });

    expect(response.status).toBe(401);
  });

  it("rejects suspended accounts", async () => {
    const { user } = await makeShop();

    await prisma.user.update({
      where: { id: user.id },
      data: { status: "SUSPENDED" }
    });

    const response = await request("/auth/me", {
      headers: bearer(signToken(user.id))
    });

    expect(response.status).toBe(403);
  });

  it("revokes old tokens after logout", async () => {
    const { user } = await makeShop();

    const token = signToken(user.id);

    const before = await request("/auth/me", {
      headers: bearer(token)
    });

    expect(before.status).toBe(200);

    const logout = await request("/auth/logout", {
      method: "POST",
      headers: bearer(token)
    });

    expect(logout.status).toBe(200);

    const after = await request("/auth/me", {
      headers: bearer(token)
    });

    expect(after.status).toBe(401);
  });

  it("allows fresh login after session revocation", async () => {
    const { user } = await makeShop();

    const password = "SecurityTest123";

    await prisma.user.update({
      where: { id: user.id },
      data: {
        passwordHash: await bcrypt.hash(password, 12),
        sessionVersion: 1
      }
    });

    const response = await request("/auth/login", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: allowedOrigin
      },
      body: JSON.stringify({
        email: user.email,
        password
      })
    });

    expect(response.status).toBe(200);

    const cookie = response.headers.get("set-cookie");

    expect(cookie).toContain("sid=");

    const sessionCookie = cookie!.split(";")[0];

    const authenticated = await request("/auth/me", {
      headers: {
        Cookie: sessionCookie
      }
    });

    expect(authenticated.status).toBe(200);
  });
});

describe("CSRF protection", () => {

  it("rejects unauthorized origins", async () => {
    const response = await request("/auth/logout", {
      method: "POST",
      headers: {
        Origin: "https://untrusted.example"
      }
    });

    expect(response.status).toBe(403);

    const body = await response.json();

    expect(body.error.code).toBe("CSRF_FORBIDDEN");
  });

  it("rejects cookie requests without origin", async () => {
    const { user } = await makeShop();

    const response = await request("/auth/logout", {
      method: "POST",
      headers: {
        Cookie: `sid=${signToken(user.id)}`
      }
    });

    expect(response.status).toBe(403);
  });

  it("accepts trusted origins", async () => {
    const { user } = await makeShop();

    const response = await request("/auth/logout", {
      method: "POST",
      headers: {
        Origin: allowedOrigin,
        Cookie: `sid=${signToken(user.id)}`
      }
    });

    expect(response.status).toBe(200);
  });

  it("allows authenticated GET requests", async () => {
    const { user } = await makeShop();

    const response = await request("/auth/me", {
      headers: {
        Cookie: `sid=${signToken(user.id)}`
      }
    });

    expect(response.status).toBe(200);
  });
});

describe("Role-based access control", () => {

  it("prevents suppliers from accessing shop forecasting", async () => {
    const { user } = await makeSupplier();

    const response = await request("/forecasting/products", {
      headers: bearer(signToken(user.id))
    });

    expect(response.status).toBe(403);
  });

  it("allows active shop owners to access forecasting", async () => {
    const { user } = await makeShop();

    const response = await request("/forecasting/products", {
      headers: bearer(signToken(user.id))
    });

    expect(response.status).toBe(200);
  });

  it("rejects pending shop owners", async () => {
    const { user } = await makeShop();

    await prisma.user.update({
      where: { id: user.id },
      data: { status: "PENDING" }
    });

    const response = await request("/forecasting/products", {
      headers: bearer(signToken(user.id))
    });

    expect(response.status).toBe(403);
  });
});

describe("Password reset security", () => {

  it("revokes existing sessions after password reset", async () => {
    const { user } = await makeShop();

    const resetToken = crypto.randomBytes(32).toString("hex");

    await prisma.user.update({
      where: { id: user.id },
      data: {
        resetTokenHash: crypto
          .createHash("sha256")
          .update(resetToken)
          .digest("hex"),
        resetTokenExp: new Date(Date.now() + 600000)
      }
    });

    const oldToken = signToken(user.id);

    const response = await request("/auth/reset-password", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: allowedOrigin
      },
      body: JSON.stringify({
        token: resetToken,
        password: "NewSecurityPassword123"
      })
    });

    expect(response.status).toBe(200);

    const oldSession = await request("/auth/me", {
      headers: bearer(oldToken)
    });

    expect(oldSession.status).toBe(401);

    const updated = await prisma.user.findUniqueOrThrow({
      where: { id: user.id }
    });

    expect(updated.sessionVersion).toBe(1);
    expect(updated.resetTokenHash).toBeNull();
    expect(updated.resetTokenExp).toBeNull();

    expect(
      await bcrypt.compare(
        "NewSecurityPassword123",
        updated.passwordHash
      )
    ).toBe(true);

    // A consumed reset token cannot be reused.
    const reused = await request("/auth/reset-password", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: allowedOrigin
      },
      body: JSON.stringify({
        token: resetToken,
        password: "AnotherPassword123"
      })
    });

    expect(reused.status).toBe(400);
  });
});