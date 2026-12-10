import { prisma } from "../../services/prisma";
import { mlPost } from "../../services/ml-client";
import { HttpError } from "../../utils/http";
import { effectiveAvailable } from "../inventory/expiry";
import { toDailyPairs } from "../recommendations/recommendation-rules";

interface MlForecast {
  product_id: string;
  method: string;
  method_version: string;
  horizon_days: number;
  forecast_dates: string[];
  daily_forecast: number[];
  total_forecast: number;
  daily_std: number;
  history_days: number;
  validation: {
    method: string;
    mae: number | null;
    rmse: number | null;
  }[];
  fallback_reason: string | null;
  generated_at: string;
}

// List products belonging to the current shop.

export async function listForecastProducts(
  shopId: string
) {
  const items = await prisma.shopInventory.findMany({
    where: {
      shopId,
      isArchived: false
    },
    include: {
      product: true
    }
  });

  return items.map((item) => ({
    inventoryId: item.id,
    productId: item.productId,
    name: item.product.name,
    sku: item.product.sku,
    quantity: item.quantity,
    reserved: item.reserved,
    perishable: item.product.perishable
  }));
}

// Generate an independent demand forecast.

export async function generateDemandForecast(
  shopId: string,
  productId: string,
  horizonDays: number,
  historyDays: number = 90
) {
  const now = new Date();

  const item = await prisma.shopInventory.findFirst({
    where: {
      shopId,
      productId,
      isArchived: false
    },
    include: {
      product: true,
      batches: {
        where: {
          quantity: { gt: 0 }
        }
      }
    }
  });

  if (!item) {
    throw new HttpError(
      404,
      "Product not found in your inventory.",
      "PRODUCT_NOT_FOUND"
    );
  }

  const sales = await prisma.saleItem.findMany({
    where: {
      inventoryId: item.id,
      sale: {
        shopId,
        soldAt: {
          gte: new Date(
            now.getTime() -
            historyDays * 86_400_000
          )
        }
      }
    },
    select: {
      quantity: true,
      sale: {
        select: {
          soldAt: true
        }
      }
    }
  });

  const history = toDailyPairs(
    sales.map((sale) => ({
      quantity: sale.quantity,
      soldAt: sale.sale.soldAt
    })),
    now
  );

  let forecast: MlForecast;

  try {
    forecast = await mlPost<MlForecast>(
      "/ml/forecast",
      {
        product_id: productId,
        history,
        horizon_days: horizonDays
      },
      8000
    );
  } catch {
    throw new HttpError(
      503,
      "Forecasting service is unavailable.",
      "ML_UNAVAILABLE"
    );
  }

  if (
    !Array.isArray(forecast.forecast_dates) ||
    !Array.isArray(forecast.daily_forecast) ||
    forecast.forecast_dates.length !== horizonDays ||
    forecast.daily_forecast.length !== horizonDays
  ) {
    throw new HttpError(
      502,
      "Invalid forecasting service response.",
      "INVALID_FORECAST"
    );
  }

  const averageDemand =
    forecast.total_forecast / horizonDays;

  const availableStock = Math.max(
    0,
    item.product.perishable
      ? effectiveAvailable(
          item.batches,
          averageDemand,
          now
        ) - item.reserved
      : item.quantity - item.reserved
  );

  let stockoutDate: string | null = null;

  let remainingStock = availableStock;

  if (history.length > 0) {
    for (
      let index = 0;
      index < forecast.daily_forecast.length;
      index++
    ) {
      const demand = forecast.daily_forecast[index];

      remainingStock -= demand;

      if (demand > 0 && remainingStock <= 0) {
        stockoutDate =
          forecast.forecast_dates[index];
        break;
      }
    }
  }

  return {
    product: {
      id: item.productId,
      name: item.product.name,
      sku: item.product.sku,
      perishable: item.product.perishable
    },

    inventory: {
      currentStock: item.quantity,
      reservedStock: item.reserved,
      availableStock,
      estimatedStockoutDate: stockoutDate
    },

    forecast: {
      method: forecast.method,
      methodVersion: forecast.method_version,
      horizonDays,
      historyDays: forecast.history_days,
      totalDemand: forecast.total_forecast,

      averageDailyDemand:
        Math.round(averageDemand * 100) / 100,

      dailyStd: forecast.daily_std,
      validation: forecast.validation,
      fallbackReason: forecast.fallback_reason,
      generatedAt: forecast.generated_at,

      points: forecast.forecast_dates.map(
        (date, index) => ({
          date,
          demand: forecast.daily_forecast[index]
        })
      )
    },

    hasSalesHistory: history.length > 0,

    advisoryOnly: true
  };
}