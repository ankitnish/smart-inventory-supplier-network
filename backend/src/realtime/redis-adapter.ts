
import { Server } from "socket.io";
import { createAdapter } from "@socket.io/redis-adapter";
import Redis from "ioredis";
import { env } from "../config/env";

export async function initializeRedisAdapter(
  io: Server
): Promise<void> {
  if (!env.REDIS_URL) {
    console.warn(
      "[Redis] REDIS_URL not configured. Using local adapter."
    );
    return;
  }

  const pubClient = new Redis(env.REDIS_URL, {
    lazyConnect: true,
    connectTimeout: 5000,
    retryStrategy: (times) =>
      Math.min(times * 200, 2000),
  });

  const subClient = pubClient.duplicate();

  pubClient.on("error", (error) => {
    console.error("[Redis Publisher]", error.message);
  });

  subClient.on("error", (error) => {
    console.error("[Redis Subscriber]", error.message);
  });

  try {
    await Promise.all([
      pubClient.connect(),
      subClient.connect(),
    ]);

    io.adapter(createAdapter(pubClient, subClient));

    console.log(
      "[Socket.IO] Redis adapter connected successfully"
    );
  } catch (error) {
    pubClient.disconnect();
    subClient.disconnect();

    console.error(
      "[Socket.IO] Redis connection failed:",
      error
    );

    console.warn(
      "[Socket.IO] Falling back to local adapter"
    );
  }
}
