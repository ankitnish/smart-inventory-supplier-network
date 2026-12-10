import http from "http";
import { env } from "./config/env";
import { createApp } from "./app";
import { prisma } from "./services/prisma";

import { initializeSocket } from "./realtime/socket";

import {
  initializeRedisAdapter,
  closeRedisAdapter
} from "./realtime/redis-adapter";

import {
  startExpiryScheduler,
  stopExpiryScheduler
} from "./services/expiry-scheduler";

async function startServer() {
  const server = http.createServer(createApp());

  const io = initializeSocket(server);

  await initializeRedisAdapter(io);

  let shuttingDown = false;

  async function shutdown(signal: string) {
    if (shuttingDown) return;

    shuttingDown = true;

    console.log(`[Server] Received ${signal}`);

    const forceExit = setTimeout(() => {
      console.error("[Server] Shutdown timed out");
      process.exit(1);
    }, 8000);

    forceExit.unref();

    try {
      stopExpiryScheduler();

      console.log("[Server] Expiry scheduler stopped");

      await new Promise<void>((resolve) => {
        io.close(() => resolve());
      });

      console.log("[Server] HTTP and Socket.IO closed");

      await closeRedisAdapter();

      await prisma.$disconnect();

      console.log("[Server] Database disconnected");

      clearTimeout(forceExit);

      console.log("[Server] Graceful shutdown completed");

      process.exit(0);

    } catch (error) {
      console.error("[Server] Shutdown failed:", error);

      process.exit(1);
    }
  }

  process.on("SIGTERM", () => {
    void shutdown("SIGTERM");
  });

  process.on("SIGINT", () => {
    void shutdown("SIGINT");
  });

  server.listen(env.PORT, () => {
    startExpiryScheduler();

    console.log(
      JSON.stringify({
        level: "info",
        msg: `API listening on :${env.PORT}`
      })
    );
  });
}

startServer().catch((error) => {
  console.error("Failed to start server:", error);

  process.exit(1);
});