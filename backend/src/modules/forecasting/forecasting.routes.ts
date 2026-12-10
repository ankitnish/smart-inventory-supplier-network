import { Router } from "express";
import { z } from "zod";

import {
  asyncHandler,
  ok
} from "../../utils/http";

import {
  requireAuth,
  requireRole,
  requireActive,
  shopIdOf
} from "../../middleware/auth";

import {
  listForecastProducts,
  generateDemandForecast
} from "./forecasting.service";

const r = Router();

r.use(
  requireAuth,
  requireRole("SHOP_OWNER"),
  requireActive
);

// GET /api/forecasting/products

r.get(
  "/products",
  asyncHandler(async (req, res) => {
    const products = await listForecastProducts(
      shopIdOf(req)
    );

    ok(res, products);
  })
);

// POST /api/forecasting/generate

r.post(
  "/generate",
  asyncHandler(async (req, res) => {
    const body = z.object({
      productId: z.string().min(1),

      horizonDays: z.union([
        z.literal(7),
        z.literal(14),
        z.literal(30)
      ]).default(7),

      historyDays: z.number()
        .int()
        .min(14)
        .max(365)
        .default(90)

    }).parse(req.body);

    const result = await generateDemandForecast(
      shopIdOf(req),
      body.productId,
      body.horizonDays,
      body.historyDays
    );

    ok(res, result);
  })
);

export default r;