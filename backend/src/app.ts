import express from "express";
import { csrfProtection } from "./middleware/csrf";
import forecasting from "./modules/forecasting/forecasting.routes";
import helmet from "helmet";
import cors from "cors";
import cookieParser from "cookie-parser";
import rateLimit from "express-rate-limit";
import { env } from "./config/env";
import { errorHandler } from "./utils/http";
import auth from "./modules/auth/auth.routes";
import products from "./modules/products/products.routes";
import inventory from "./modules/inventory/inventory.routes";
import sales from "./modules/inventory/sales.routes";
import suppliers from "./modules/products/suppliers.routes";
import purchaseOrders from "./modules/purchase-orders/purchase-orders.routes";
import supplierPortal from "./modules/purchase-orders/supplier-portal.routes";
import analytics from "./modules/analytics/analytics.routes";
import notifications from "./modules/notifications/notifications.routes";
import admin from "./modules/admin/admin.routes";
import recommendations from "./modules/recommendations/recommendations.routes";

export function createApp() {
  const app = express();
  app.set("trust proxy", 1);
  app.use(helmet());
  app.use(cors({ origin: env.CORS_ORIGIN.split(","), credentials: true })); // explicit allow-list, never "*"
  app.use(express.json({ limit: "100kb" }));
  app.use(cookieParser());
  app.use(csrfProtection);
  app.use(rateLimit({ windowMs: 60_000, limit: 300, standardHeaders: true, legacyHeaders: false }));
  app.get("/api/health", (_req, res) => res.json({ status: "ok" }));
  app.use("/api/auth", auth);
  app.use("/api/products", products);
  app.use("/api/inventory", inventory);
  app.use("/api/sales", sales);
  app.use("/api/suppliers", suppliers);          // shop-facing discovery and comparison
  app.use("/api/purchase-orders", purchaseOrders); // shop-facing procurement
  app.use("/api/analytics", analytics);
  app.use("/api/notifications", notifications);
  app.use("/api/admin", admin); // every route requires an ACTIVE administrator, checked server-side
  app.use("/api/recommendations", recommendations); // advisory only: never orders or changes stock by itself
  app.use("/api/forecasting", forecasting);
  app.use("/api/supplier", supplierPortal);       // supplier portal (listings, stock, incoming orders, deliveries)
  // Next modules (Phase 2+): products, inventory, sales, purchase-orders, deliveries, analytics, recommendations, notifications, admin
  app.use((_req, res) => res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Route not found" } }));
  app.use(errorHandler);
  return app;
}
