
import { Server as HttpServer } from "http";
import { Server } from "socket.io";
import { env } from "../config/env";
import { socketAuth } from "./socket-auth";
import type { AuthUser } from "../middleware/auth";

let io: Server | undefined;

export function initializeSocket(server: HttpServer): Server {
    const origins = env.CORS_ORIGIN
        .split(",")
        .map((origin) => origin.trim());

    io = new Server(server, {
        cors: {
            origin: origins,
            credentials: true,
        },
        allowRequest: (req, callback) => {
            const origin = req.headers.origin;
            callback(null, !origin || origins.includes(origin));
        },
        pingTimeout: 20000,
        pingInterval: 25000,
    });

    io.use(socketAuth);

    io.on("connection", (socket) => {
        const user = socket.data.user as AuthUser;

        socket.join(`user:${user.id}`);

        if (user.status === "ACTIVE") {
            if (user.shopId) {
                socket.join(`shop:${user.shopId}`);
            }

            if (user.supplierId) {
                socket.join(`supplier:${user.supplierId}`);
            }

            if (user.role === "ADMIN") {
                socket.join("admin");
            }
        }

        const expiresAt = socket.data.expiresAt;

        let expiryTimer: ReturnType<typeof setTimeout> | undefined;

        if (typeof expiresAt === "number") {
            const remaining = expiresAt * 1000 - Date.now();

            if (remaining <= 0) {
                socket.disconnect(true);
                return;
            }

            expiryTimer = setTimeout(() => {
                socket.disconnect(true);
            }, Math.min(remaining, 2147483647));
        }

        console.log(`[Socket.IO] Connected: ${socket.id}`);

        socket.on("disconnect", () => {
            if (expiryTimer) {
                clearTimeout(expiryTimer);
            }

            console.log(`[Socket.IO] Disconnected: ${socket.id}`);
        });
    });

    return io;
}

export function getIO(): Server | undefined {
    return io;
}
