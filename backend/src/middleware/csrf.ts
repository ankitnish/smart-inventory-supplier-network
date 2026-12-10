import { Request, Response, NextFunction } from "express";
import { env } from "../config/env";
import { HttpError } from "../utils/http";

const allowedOrigins = new Set(
  env.CORS_ORIGIN
    .split(",")
    .map(origin => origin.trim())
    .filter(Boolean)
);

const safeMethods = new Set([
  "GET",
  "HEAD",
  "OPTIONS"
]);

export function csrfProtection(
  req: Request,
  _res: Response,
  next: NextFunction
) {
  if (safeMethods.has(req.method)) {
    return next();
  }

  const origin = req.get("origin");

  if (origin) {
    if (!allowedOrigins.has(origin)) {
      return next(
        new HttpError(
          403,
          "Request origin is not allowed",
          "CSRF_FORBIDDEN"
        )
      );
    }

    return next();
  }

  // Cookie-authenticated requests must provide an origin.
  if (req.cookies?.sid) {
    return next(
      new HttpError(
        403,
        "Missing request origin",
        "CSRF_FORBIDDEN"
      )
    );
  }

  // Allow non-browser API clients without session cookies.
  next();
}