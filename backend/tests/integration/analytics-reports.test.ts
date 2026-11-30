import { describe, it, expect, beforeAll } from "vitest";
import { prisma } from "../../src/services/prisma";
import { forecastVsActual, inventoryValue, productPerformance, salesSeries, stockouts, supplierPerformance } from "../../src/modules/analytics/analytics-reports";
import { day, makeInventory, makeProduct, makeShop, makeSupplier, uid } from "./fixtures";

beforeAll(() => expect(process.env.DATABASE_URL).toMatch(/_test(\?|$)/)); // never run against the real database

const sell = (shopId: string, userId: string, inventoryId: string, qty: number, soldAt: Date, price = "10.00") =>
  prisma.sale.create({ data: { shopId, idempotencyKey: `a-${uid()}`, createdById: userId, soldAt, total: String(qty * Number(price)), items: { create: [{ inventoryId, quantity: qty, unitPrice: price, lineTotal: String(qty * Number(price)) }] } } });
const range = (days: number) => ({ from: new Date(Date.now() - days * 86_400_000), to: new Date() });

describe("sales report", () => {
  it("totals and zero-fills quiet days, and ignores other shops", async () => {
    const a = await makeShop(); const b = await makeShop(); const inv = await makeInventory(a.shop.id, (await makeProduct()).id, 100); const other = await makeInventory(b.shop.id, (await makeProduct()).id, 100);
    await sell(a.shop.id, a.user.id, inv.id, 3, day(-2)); await sell(a.shop.id, a.user.id, inv.id, 2, day(-2)); await sell(a.shop.id, a.user.id, inv.id, 5, day(0));
    await sell(b.shop.id, b.user.id, other.id, 99, day(-1)); // must not appear in shop A's numbers
    const { from, to } = range(4); const r = await salesSeries(a.shop.id, from, to, "day");
    expect(r.totals).toEqual({ revenue: "100", units: 10, transactions: 3 });
    expect(r.series.length).toBeGreaterThanOrEqual(4);
    expect(r.series.find((s) => s.units === 5)).toBeTruthy(); expect(r.series.filter((s) => s.units === 0).length).toBeGreaterThanOrEqual(2);
  });
  it("can be limited to one product", async () => {
    const { user, shop } = await makeShop(); const p1 = await makeProduct(); const p2 = await makeProduct(); const i1 = await makeInventory(shop.id, p1.id, 50); const i2 = await makeInventory(shop.id, p2.id, 50);
    await sell(shop.id, user.id, i1.id, 4, day(-1)); await sell(shop.id, user.id, i2.id, 6, day(-1));
    const { from, to } = range(3); expect((await salesSeries(shop.id, from, to, "day", p2.id)).totals.units).toBe(6);
  });
});

describe("stock and product reports", () => {
  it("values stock at cost and retail", async () => {
    const { shop } = await makeShop(); await makeInventory(shop.id, (await makeProduct()).id, 10); // cost 5, selling 10
    const v = await inventoryValue(shop.id); expect([v.units, v.costValue, v.retailValue, v.potentialMargin]).toEqual([10, "50", "100", "50"]);
  });
  it("ranks top sellers and slow movers", async () => {
    const { user, shop } = await makeShop(); const fast = await makeInventory(shop.id, (await makeProduct()).id, 50); const slow = await makeInventory(shop.id, (await makeProduct()).id, 50);
    await sell(shop.id, user.id, fast.id, 9, day(-1)); const { from, to } = range(7); const r = await productPerformance(shop.id, from, to);
    expect(r.top[0].units).toBe(9); expect(r.slow[0]).toMatchObject({ onHand: 50, units: 0 });
    expect(slow.id).not.toBe(fast.id);
  });
  it("counts a stockout when a decrease takes stock to exactly zero", async () => {
    const { user, shop } = await makeShop(); const inv = await makeInventory(shop.id, (await makeProduct()).id, 2);
    await prisma.stockMovement.create({ data: { inventoryId: inv.id, type: "SALE", delta: -2, balanceAfter: 0, reason: "Sale", actorId: user.id } });
    await prisma.stockMovement.create({ data: { inventoryId: inv.id, type: "SALE", delta: -1, balanceAfter: 5, reason: "Sale", actorId: user.id } }); // not a stockout
    await prisma.shopInventory.update({ where: { id: inv.id }, data: { quantity: 0 } });
    const { from, to } = range(7); const r = await stockouts(shop.id, from, to);
    expect(r.total).toBe(1); expect(r.items[0].count).toBe(1); expect(r.currentlyOut).toBe(1);
  });
});

describe("supplier performance", () => {
  it("counts outcomes per supplier and never invents a rate with no decided orders", async () => {
    const { shop } = await makeShop(); const s1 = await makeSupplier(); const s2 = await makeSupplier();
    const mk = (supplierId: string, status: "DELIVERED" | "REJECTED" | "SUBMITTED", received?: Date) => prisma.purchaseOrder.create({ data: { number: `PO-${uid()}`, shopId: shop.id, supplierId, status, total: "100.00", receivedAt: received ?? null, createdAt: day(-4) } });
    await mk(s1.supplier.id, "DELIVERED", day(-2)); await mk(s1.supplier.id, "DELIVERED", day(-1)); await mk(s1.supplier.id, "REJECTED"); await mk(s2.supplier.id, "SUBMITTED");
    const { from, to } = range(10); const rows = await supplierPerformance(shop.id, from, to);
    const a = rows.find((r) => r.supplier === s1.supplier.name && r.orders === 3)!; const b = rows.find((r) => r.orders === 1)!;
    expect([a.delivered, a.rejected, a.spend, a.fulfilmentRate]).toEqual([2, 1, "200", 0.667]); expect(a.avgDaysToReceive).toBeGreaterThan(1);
    expect(b.fulfilmentRate).toBeNull(); expect(b.avgDaysToReceive).toBeNull();
  });
});

describe("forecast versus actual", () => {
  it("scores a past forecast on completed days only, and says nothing when there is nothing to score", async () => {
    const { user, shop } = await makeShop(); const product = await makeProduct(); const inv = await makeInventory(shop.id, product.id, 100);
    const none = await forecastVsActual(shop.id, product.id, 14); expect(none.forecast).toBeNull(); expect(none.evaluation).toBeNull();
    await sell(shop.id, user.id, inv.id, 4, day(-5)); await sell(shop.id, user.id, inv.id, 6, day(-4)); await sell(shop.id, user.id, inv.id, 5, day(-3));
    await prisma.forecast.create({ data: { shopId: shop.id, productId: product.id, method: "moving_average", methodVersion: "baseline-1.0", horizonDays: 3, totalDemand: 15, dailyValues: [5, 5, 5], generatedAt: day(-5) } });
    const r = await forecastVsActual(shop.id, product.id, 14);
    expect(r.evaluation).toMatchObject({ forecastsEvaluated: 1, daysEvaluated: 3, mae: 0.667 });
    expect(r.forecast!.values).toHaveLength(3); expect(r.actual).toHaveLength(14);
    await prisma.forecast.create({ data: { shopId: shop.id, productId: product.id, method: "moving_average", methodVersion: "baseline-1.0", horizonDays: 3, totalDemand: 15, dailyValues: [5, 5, 5], generatedAt: new Date() } }); // starts today: nothing scoreable
    expect((await forecastVsActual(shop.id, product.id, 14)).evaluation!.forecastsEvaluated).toBe(1);
  });
  it("refuses a product the shop does not stock", async () => {
    const { shop } = await makeShop(); await expect(forecastVsActual(shop.id, (await makeProduct()).id, 14)).rejects.toMatchObject({ status: 404 });
  });
});
