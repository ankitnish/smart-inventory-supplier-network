import { Socket } from "socket.io";
import jwt from "jsonwebtoken";
import { env } from "../config/env";
import { prisma } from "../services/prisma";
import type { AuthUser } from "../middleware/auth";

export async function socketAuth(
  socket: Socket,
  next: (err?: Error) => void
) {
  try {
    const cookies = socket.handshake.headers.cookie || "";

    const sessionCookie = cookies
      .split(";")
      .map((cookie) => cookie.trim())
      .find((cookie) => cookie.startsWith("sid="));

    const token = sessionCookie
      ? decodeURIComponent(sessionCookie.slice(4))
      : socket.handshake.auth?.token;

    if (typeof token !== "string" || !token) {
      return next(new Error("UNAUTHENTICATED"));
    }

    const payload = jwt.verify(token, env.JWT_SECRET, {
      algorithms: ["HS256"]
    });

    if (
      typeof payload === "string" ||
      typeof payload.sub !== "string" ||
      !payload.sub.trim() ||
      typeof payload.exp !== "number" ||
      !Number.isFinite(payload.exp) ||
      payload.exp * 1000 <= Date.now() ||
      typeof payload.sessionVersion !== "number" ||
      !Number.isSafeInteger(payload.sessionVersion) ||
      payload.sessionVersion < 0
    ) {
      return next(new Error("INVALID_TOKEN"));
    }

    const user = await prisma.user.findUnique({
      where: {
        id: payload.sub
      },
      include: {
        shop: true,
        supplier: true
      }
    });

    if (!user) {
      return next(new Error("ACCOUNT_NOT_FOUND"));
    }

    if (user.sessionVersion !== payload.sessionVersion) {
      return next(new Error("SESSION_REVOKED"));
    }

    if (
      user.status === "SUSPENDED" ||
      user.status === "REJECTED"
    ) {
      return next(new Error("ACCOUNT_INACTIVE"));
    }

    const authUser: AuthUser = {
      id: user.id,
      role: user.role,
      status: user.status,
      shopId: user.shop?.id,
      supplierId: user.supplier?.id
    };

    socket.data.user = authUser;
    socket.data.expiresAt = payload.exp;
    socket.data.sessionVersion = payload.sessionVersion;

    next();

  } catch {
    next(new Error("AUTHENTICATION_FAILED"));
  }
}