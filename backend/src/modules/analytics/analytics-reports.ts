import { Decimal } from "@prisma/client/runtime/library";
import { prisma } from "../../services/prisma";
import { HttpError } from "../../utils/http";
import { Granularity, addDays, bucketKey, evaluateForecast, mae, periodKeys, rmse } from "./analytics-math";

const DAY = 86_400_000, iso = (d: Date) => d.toISOString().slice(0, 10), zero = () => new Decimal(0);
type Money = Decimal;

export async function salesSeries(shopId: string, from: Date, to: Date, g: Granularity, productId?: string) {
  const rows = await prisma.saleItem.findMany({ where: { sale: { shopId, soldAt: { gte: from, lte: to } }, ...(productId ? { inventory: { productId } } : {}) },
    select: { quantity: true, lineTotal: true, saleId: true, sale: { select: { soldAt: true } } } });
  const acc = new Map<string, { revenue: Money; units: number; sales: Set<string> }>();
  for (const k of periodKeys(from, to, g)) acc.set(k, { revenue: zero(), units: 0, sales: new Set() });
  const allSales = new Set<string>(); let revenue = zero(), units = 0;
  for (const r of rows) {
    const a = acc.get(bucketKey(r.sale.soldAt, g)); if (!a) continue;
    a.revenue = a.revenue.add(r.lineTotal); a.units += r.quantity; a.sales.add(r.saleId);
    revenue = revenue.add(r.lineTotal); units += r.quantity; allSales.add(r.saleId);
  }
  return { granularity: g, totals: { revenue: revenue.toString(), units, transactions: allSales.size },
    series: [...acc.entries()].map(([period, a]) => ({ period, revenue: a.revenue.toString(), units: a.units, transactions: a.sales.size })) };
}

export async function inventoryValue(shopId: string) {
  const rows = await prisma.shopInventory.findMany({ where: { shopId, isArchived: false }, include: { product: { select: { category: { select: { name: true } } } } } });
  let cost = zero(), retail = zero(), units = 0; const byCat = new Map<string, Money>();
  for (const r of rows) {
    const c = new Decimal(r.costPrice).mul(r.quantity); cost = cost.add(c); retail = retail.add(new Decimal(r.sellingPrice).mul(r.quantity)); units += r.quantity;
    const name = r.product.category.name; byCat.set(name, (byCat.get(name) ?? zero()).add(c));
  }
  return { units, costValue: cost.toString(), retailValue: retail.toString(), potentialMargin: retail.sub(cost).toString(),
    byCategory: [...byCat.entries()].sort((a, b) => b[1].comparedTo(a[1])).map(([category, v]) => ({ category, costValue: v.toString() })) };
}

export async function productPerformance(shopId: string, from: Date, to: Date) {
  const [sold, inv] = await Promise.all([
    prisma.saleItem.groupBy({ by: ["inventoryId"], where: { sale: { shopId, soldAt: { gte: from, lte: to } } }, _sum: { quantity: true, lineTotal: true } }),
    prisma.shopInventory.findMany({ where: { shopId, isArchived: false }, include: { product: { select: { name: true, sku: true } } } }),
  ]);
  type Inv = (typeof inv)[number];
  const byId = new Map<string, Inv>(inv.map((i): [string, Inv] => [i.id, i]));
  const units = new Map<string, number>(sold.map((s): [string, number] => [s.inventoryId, s._sum.quantity ?? 0]));
  const top = sold.filter((s) => byId.has(s.inventoryId)).sort((a, b) => (b._sum.quantity ?? 0) - (a._sum.quantity ?? 0)).slice(0, 5)
    .map((s) => ({ name: byId.get(s.inventoryId)!.product.name, sku: byId.get(s.inventoryId)!.product.sku, units: s._sum.quantity ?? 0, revenue: (s._sum.lineTotal ?? zero()).toString() }));
  const slow = inv.filter((i) => i.quantity > 0).map((i) => ({ name: i.product.name, sku: i.product.sku, onHand: i.quantity, units: units.get(i.id) ?? 0 }))
    .sort((a, b) => a.units - b.units || b.onHand - a.onHand).slice(0, 5);
  return { top, slow };
}

/** A stockout event is a stock decrease that took an item to exactly zero. */
export async function stockouts(shopId: string, from: Date, to: Date) {
  const [ev, currentlyOut] = await Promise.all([
    prisma.stockMovement.findMany({ where: { inventory: { shopId }, delta: { lt: 0 }, balanceAfter: 0, createdAt: { gte: from, lte: to } },
      select: { inventoryId: true, createdAt: true, inventory: { select: { product: { select: { name: true, sku: true } } } } } }),
    prisma.shopInventory.count({ where: { shopId, isArchived: false, quantity: 0 } }),
  ]);
  const g = new Map<string, { name: string; sku: string; count: number; lastAt: Date }>();
  for (const e of ev) {
    const cur = g.get(e.inventoryId);
    if (cur) { cur.count++; if (e.createdAt > cur.lastAt) cur.lastAt = e.createdAt; } else g.set(e.inventoryId, { name: e.inventory.product.name, sku: e.inventory.product.sku, count: 1, lastAt: e.createdAt });
  }
  return { total: ev.length, currentlyOut, items: [...g.values()].sort((a, b) => b.count - a.count) };
}

export async function supplierPerformance(shopId: string, from: Date, to: Date) {
  const orders = await prisma.purchaseOrder.findMany({ where: { shopId, status: { not: "DRAFT" }, createdAt: { gte: from, lte: to } }, include: { supplier: { select: { id: true, name: true } } } });
  const g = new Map<string, { supplier: string; orders: number; delivered: number; rejected: number; cancelled: number; spend: Money; days: number[] }>();
  for (const o of orders) {
    const x = g.get(o.supplierId) ?? { supplier: o.supplier.name, orders: 0, delivered: 0, rejected: 0, cancelled: 0, spend: zero(), days: [] as number[] };
    x.orders++;
    if (o.status === "DELIVERED") { x.delivered++; x.spend = x.spend.add(o.total); }
    if (o.status === "REJECTED") x.rejected++;
    if (o.status === "CANCELLED") x.cancelled++;
    if (o.receivedAt) x.days.push((o.receivedAt.getTime() - o.createdAt.getTime()) / DAY);
    g.set(o.supplierId, x);
  }
  return [...g.values()].map((x) => ({ supplier: x.supplier, orders: x.orders, delivered: x.delivered, rejected: x.rejected, cancelled: x.cancelled, spend: x.spend.toString(),
    avgDaysToReceive: x.days.length ? Math.round((x.days.reduce((a, b) => a + b, 0) / x.days.length) * 10) / 10 : null,
    fulfilmentRate: x.delivered + x.rejected > 0 ? Math.round((x.delivered / (x.delivered + x.rejected)) * 1000) / 1000 : null })).sort((a, b) => b.orders - a.orders);
}

export async function orderTrend(shopId: string, from: Date, to: Date, g: Granularity) {
  const orders = await prisma.purchaseOrder.findMany({ where: { shopId, status: { not: "DRAFT" }, createdAt: { gte: from, lte: to } }, select: { status: true, total: true, createdAt: true } });
  const acc = new Map<string, { orders: number; spend: Money }>(); for (const k of periodKeys(from, to, g)) acc.set(k, { orders: 0, spend: zero() });
  const byStatus: Record<string, number> = {};
  for (const o of orders) {
    byStatus[o.status] = (byStatus[o.status] ?? 0) + 1;
    const a = acc.get(bucketKey(o.createdAt, g)); if (!a) continue;
    a.orders++; if (o.status !== "CANCELLED" && o.status !== "REJECTED") a.spend = a.spend.add(o.total); // spend excludes orders that never went ahead
  }
  return { granularity: g, byStatus, series: [...acc.entries()].map(([period, a]) => ({ period, orders: a.orders, spend: a.spend.toString() })) };
}

/** Actual sales against the stored forecasts. Past forecasts are scored (MAE/RMSE) only on days that have fully passed. */
export async function forecastVsActual(shopId: string, productId: string, days: number) {
  const inv = await prisma.shopInventory.findFirst({ where: { shopId, productId, isArchived: false } });
  if (!inv) throw new HttpError(404, "Product not found", "NOT_FOUND");
  const now = new Date(), today = iso(now), since = new Date(now.getTime() - 120 * DAY);
  const [forecasts, sales] = await Promise.all([
    prisma.forecast.findMany({ where: { shopId, productId, generatedAt: { gte: since } }, orderBy: { generatedAt: "desc" }, take: 30 }),
    prisma.saleItem.findMany({ where: { inventoryId: inv.id, sale: { soldAt: { gte: since } } }, select: { quantity: true, sale: { select: { soldAt: true } } } }),
  ]);
  const actualByDate: Record<string, number> = {};
  for (const s of sales) { const k = iso(s.sale.soldAt); actualByDate[k] = (actualByDate[k] ?? 0) + s.quantity; }
  const actual = Array.from({ length: days }, (_, i) => { const date = addDays(today, -(days - i)); return { date, units: actualByDate[date] ?? 0 }; }); // completed days only
  const vals = (f: { dailyValues: unknown }) => f.dailyValues as number[];
  const latest = forecasts[0];
  const per = forecasts.map((f) => ({ method: f.method, ev: evaluateForecast(vals(f), iso(f.generatedAt), actualByDate, today) })).filter((x) => x.ev.days > 0);
  const pooled = per.flatMap((x) => x.ev.pairs);
  const methods = new Map<string, { forecasts: number; pairs: typeof pooled }>();
  for (const x of per) { const m = methods.get(x.method) ?? { forecasts: 0, pairs: [] }; m.forecasts++; m.pairs.push(...x.ev.pairs); methods.set(x.method, m); }
  return {
    actual,
    forecast: latest ? { generatedAt: latest.generatedAt, method: latest.method, values: vals(latest).map((u, k) => ({ date: addDays(iso(latest.generatedAt), k), units: u })) } : null,
    evaluation: per.length ? { forecastsEvaluated: per.length, daysEvaluated: pooled.length, mae: mae(pooled), rmse: rmse(pooled),
      byMethod: [...methods.entries()].map(([method, m]) => ({ method, forecasts: m.forecasts, days: m.pairs.length, mae: mae(m.pairs), rmse: rmse(m.pairs) })) } : null,
  };
}
