
import { Server as HttpServer } from "http";
import { Server } from "socket.io";
import { env } from "../config/env";
import { prisma } from "../services/prisma";
import { socketAuth } from "./socket-auth";
import type { AuthUser } from "../middleware/auth";

let io: Server | undefined;

const AUTH_CHECK_INTERVAL = 30_000;

export function initializeSocket(
  server: HttpServer
): Server {

  const origins = env.CORS_ORIGIN
    .split(",")
    .map((origin) => origin.trim());

  io = new Server(server, {
    cors: {
      origin: origins,
      credentials: true
    },

    allowRequest: (req, callback) => {
      const origin = req.headers.origin;

      callback(
        null,
        !origin || origins.includes(origin)
      );
    },

    pingTimeout: 20000,
    pingInterval: 25000,

    maxHttpBufferSize: 100_000
  });

  io.use(socketAuth);

  io.on("connection", (socket) => {

    const user = socket.data.user as AuthUser;

    const expiresAt = socket.data.expiresAt;

    if (
      typeof expiresAt !== "number" ||
      !Number.isFinite(expiresAt) ||
      expiresAt * 1000 <= Date.now()
    ) {
      socket.disconnect(true);
      return;
    }

    socket.join(`user:${user.id}`);

    if (user.status === "ACTIVE") {

      if (
        user.role === "SHOP_OWNER" &&
        user.shopId
      ) {
        socket.join(`shop:${user.shopId}`);
      }

      if (
        user.role === "SUPPLIER" &&
        user.supplierId
      ) {
        socket.join(
          `supplier:${user.supplierId}`
        );
      }

      if (user.role === "ADMIN") {
        socket.join("admin");
      }
    }

    let checking = false;

    // Periodically verify account authorization.

    const authTimer = setInterval(async () => {

      if (checking || !socket.connected) {
        return;
      }

      checking = true;

      try {

        const currentUser =
          await prisma.user.findUnique({

            where: {
              id: user.id
            },

            select: {
              id: true,
              role: true,
              status: true,
              sessionVersion: true,

              shop: {
                select: { id: true }
              },

              supplier: {
                select: { id: true }
              }
            }
          });

        if (
          !currentUser ||
          currentUser.sessionVersion !== socket.data.sessionVersion ||
          currentUser.status === "SUSPENDED" ||
          currentUser.status === "REJECTED" ||
          currentUser.status !== user.status ||
          currentUser.role !== user.role ||
          currentUser.shop?.id !== user.shopId ||
          currentUser.supplier?.id !== user.supplierId ||
          expiresAt * 1000 <= Date.now()
        ) {

          socket.disconnect(true);

        }

      } catch (error) {

        console.error(
          "[Socket.IO] Authorization check failed",
          error
        );

        // Fail closed when authorization
        // cannot be verified.

        socket.disconnect(true);

      } finally {

        checking = false;

      }

    }, AUTH_CHECK_INTERVAL);

    // Disconnect when JWT expires.

    const expiryTimer = setTimeout(() => {

      socket.disconnect(true);

    }, Math.min(
      expiresAt * 1000 - Date.now(),
      2147483647
    ));

    console.log(
      `[Socket.IO] Connected: ${socket.id}`
    );

    socket.on("disconnect", () => {

      clearInterval(authTimer);

      clearTimeout(expiryTimer);

      console.log(
        `[Socket.IO] Disconnected: ${socket.id}`
      );

    });

  });

  return io;
}

export function getIO(): Server | undefined {
  return io;
}
