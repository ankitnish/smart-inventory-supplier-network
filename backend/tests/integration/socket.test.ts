import {
  beforeAll,
  afterAll,
  afterEach,
  describe,
  expect,
  it
} from "vitest";

import http from "http";
import jwt from "jsonwebtoken";
import { Server } from "socket.io";
import { io as createClient, Socket } from "socket.io-client";

import { env } from "../../src/config/env";
import { prisma } from "../../src/services/prisma";
import { initializeSocket } from "../../src/realtime/socket";

import {
  emitToUser,
  emitToShop,
  REALTIME_EVENTS
} from "../../src/realtime/events";

import { makeShop, makeSupplier } from "./fixtures";

let server: http.Server;
let io: Server;
let baseUrl: string;

const clients: Socket[] = [];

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

function createSocket(token?: string) {
  const socket = createClient(baseUrl, {
    auth: { token },
    autoConnect: false,
    reconnection: false,
    transports: ["websocket"],
    timeout: 3000,
    forceNew: true
  });

  clients.push(socket);

  return socket;
}

function connect(socket: Socket): Promise<void> {
  return new Promise((resolve, reject) => {
    socket.once("connect", () => resolve());
    socket.once("connect_error", reject);
    socket.connect();
  });
}

function waitForEvent(
  socket: Socket,
  event: string
): Promise<any> {
  return new Promise((resolve, reject) => {
    const handler = (data: any) => {
      clearTimeout(timer);
      resolve(data);
    };

    const timer = setTimeout(() => {
      socket.off(event, handler);
      reject(new Error(`Event timeout: ${event}`));
    }, 3000);

    socket.once(event, handler);
  });
}

beforeAll(async () => {
  server = http.createServer();

  io = initializeSocket(server);

  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", resolve);
  });

  const address = server.address();

  if (!address || typeof address === "string") {
    throw new Error("Socket test server failed");
  }

  baseUrl = `http://127.0.0.1:${address.port}`;
});

afterEach(() => {
  for (const client of clients) {
    client.disconnect();
    client.removeAllListeners();
  }

  clients.length = 0;
});

afterAll(async () => {
  if (io) {
    await new Promise<void>((resolve) => {
      io.close(() => resolve());
    });
  }

  await prisma.$disconnect();
});

describe("Socket.IO authentication", () => {

  it("accepts valid shop owner tokens", async () => {
    const { user } = await makeShop();

    const socket = createSocket(signToken(user.id));

    await connect(socket);

    expect(socket.connected).toBe(true);
  });

  it("accepts valid supplier tokens", async () => {
    const { user } = await makeSupplier();

    const socket = createSocket(signToken(user.id));

    await connect(socket);

    expect(socket.connected).toBe(true);
  });

  it("rejects missing authentication", async () => {
    const socket = createSocket();

    await expect(connect(socket)).rejects.toThrow();

    expect(socket.connected).toBe(false);
  });

  it("rejects invalid JWT tokens", async () => {
    const socket = createSocket("invalid-token");

    await expect(connect(socket)).rejects.toThrow();

    expect(socket.connected).toBe(false);
  });

  it("rejects expired tokens", async () => {
    const { user } = await makeShop();

    const socket = createSocket(
      signToken(user.id, 0, -60)
    );

    await expect(connect(socket)).rejects.toThrow();
  });

  it("rejects revoked sessions", async () => {
    const { user } = await makeShop();

    const token = signToken(user.id);

    await prisma.user.update({
      where: { id: user.id },
      data: {
        sessionVersion: {
          increment: 1
        }
      }
    });

    const socket = createSocket(token);

    await expect(connect(socket)).rejects.toThrow();
  });

  it("rejects suspended accounts", async () => {
    const { user } = await makeShop();

    await prisma.user.update({
      where: { id: user.id },
      data: {
        status: "SUSPENDED"
      }
    });

    const socket = createSocket(signToken(user.id));

    await expect(connect(socket)).rejects.toThrow();
  });

  it("rejects tokens without session version", async () => {
    const { user } = await makeShop();

    const token = jwt.sign(
      { sub: user.id },
      env.JWT_SECRET,
      { expiresIn: 3600 }
    );

    const socket = createSocket(token);

    await expect(connect(socket)).rejects.toThrow();
  });
});

describe("Real-time notifications", () => {

  it("delivers notifications to the correct user", async () => {
    const { user } = await makeShop();

    const socket = createSocket(signToken(user.id));

    await connect(socket);

    const event = waitForEvent(
      socket,
      REALTIME_EVENTS.NOTIFICATION_CREATED
    );

    emitToUser(
      user.id,
      REALTIME_EVENTS.NOTIFICATION_CREATED,
      {
        notificationId: "test-notification"
      }
    );

    const data = await event;

    expect(data.notificationId).toBe(
      "test-notification"
    );

    expect(data.timestamp).toBeDefined();
  });

  it("isolates private user notifications", async () => {
    const first = await makeShop();
    const second = await makeShop();

    const socketA = createSocket(
      signToken(first.user.id)
    );

    const socketB = createSocket(
      signToken(second.user.id)
    );

    await Promise.all([
      connect(socketA),
      connect(socketB)
    ]);

    let receivedByWrongUser = false;

    socketB.on(
      REALTIME_EVENTS.NOTIFICATION_CREATED,
      () => {
        receivedByWrongUser = true;
      }
    );

    const event = waitForEvent(
      socketA,
      REALTIME_EVENTS.NOTIFICATION_CREATED
    );

    emitToUser(
      first.user.id,
      REALTIME_EVENTS.NOTIFICATION_CREATED,
      {
        notificationId: "private-notification"
      }
    );

    await event;

    await new Promise(resolve =>
      setTimeout(resolve, 300)
    );

    expect(receivedByWrongUser).toBe(false);
  });

  it("isolates shop inventory events", async () => {
    const first = await makeShop();
    const second = await makeShop();

    const socketA = createSocket(
      signToken(first.user.id)
    );

    const socketB = createSocket(
      signToken(second.user.id)
    );

    await Promise.all([
      connect(socketA),
      connect(socketB)
    ]);

    let receivedByWrongShop = false;

    socketB.on(
      REALTIME_EVENTS.INVENTORY_UPDATED,
      () => {
        receivedByWrongShop = true;
      }
    );

    const event = waitForEvent(
      socketA,
      REALTIME_EVENTS.INVENTORY_UPDATED
    );

    emitToShop(
      first.shop.id,
      REALTIME_EVENTS.INVENTORY_UPDATED,
      {
        quantity: 50
      }
    );

    const data = await event;

    expect(data.quantity).toBe(50);

    await new Promise(resolve =>
      setTimeout(resolve, 300)
    );

    expect(receivedByWrongShop).toBe(false);
  });

  it("prevents pending accounts from joining shop rooms", async () => {
    const { user, shop } = await makeShop();

    await prisma.user.update({
      where: { id: user.id },
      data: {
        status: "PENDING"
      }
    });

    const socket = createSocket(signToken(user.id));

    await connect(socket);

    const serverSocket = io.sockets.sockets.get(
      socket.id!
    );

    expect(serverSocket).toBeDefined();

    expect(
      serverSocket!.rooms.has(`user:${user.id}`)
    ).toBe(true);

    expect(
      serverSocket!.rooms.has(`shop:${shop.id}`)
    ).toBe(false);
  });
});