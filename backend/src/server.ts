import { startExpiryScheduler } from "./services/expiry-scheduler";
import http from "http";
import { env } from "./config/env";
import { createApp } from "./app";
import { initializeSocket } from "./realtime/socket";
import {
  initializeRedisAdapter,
} from "./realtime/redis-adapter";

async function startServer() {
  const server = http.createServer(createApp());

  const io = initializeSocket(server);

  await initializeRedisAdapter(io);

  server.listen(env.PORT, () => {
    startExpiryScheduler();
    console.log(
      JSON.stringify({
        level: "info",
        msg: `API listening on :${env.PORT}`,
      })
    );
  });
}

startServer().catch((error) => {
  console.error("Failed to start server:", error);
  process.exit(1);
});
