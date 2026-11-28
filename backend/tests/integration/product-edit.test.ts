import { describe, it, expect, beforeAll } from "vitest";
import { prisma } from "../../src/services/prisma";
import { updateShopProduct } from "../../src/modules/products/product-edit";
import { makeInventory, makeProduct, makeShop } from "./fixtures";

beforeAll(() => expect(process.env.DATABASE_URL).toMatch(/_test(\?|$)/)); // never run against the real database

describe("editing a shop's product", () => {
  it("updates prices and thresholds and records before/after in the audit log", async () => {
    const { user, shop } = await makeShop(); const inv = await makeInventory(shop.id, (await makeProduct()).id, 10); // cost 5.00, selling 10.00
    const r = await updateShopProduct(shop.id, user.id, inv.id, { sellingPrice: "12.50", minLevel: 4, reorderPoint: 15 });
    expect([r.sellingPrice.toString(), r.costPrice.toString(), r.minLevel, r.reorderPoint]).toEqual(["12.5", "5", 4, 15]);
    const log = await prisma.auditLog.findFirstOrThrow({ where: { entityId: inv.id, action: "product.update" } });
    expect(log.actorId).toBe(user.id);
    expect((log.metadata as { before: { sellingPrice: string }; after: { sellingPrice: string } }).before.sellingPrice).toBe("10");
    expect((log.metadata as { after: { sellingPrice: string } }).after.sellingPrice).toBe("12.5");
  });

  it("refuses a selling price below cost, including when only the cost changes", async () => {
    const { user, shop } = await makeShop(); const inv = await makeInventory(shop.id, (await makeProduct()).id, 10);
    await expect(updateShopProduct(shop.id, user.id, inv.id, { sellingPrice: "4.00" })).rejects.toMatchObject({ status: 422, code: "PRICE_BELOW_COST" });
    await expect(updateShopProduct(shop.id, user.id, inv.id, { costPrice: "11.00" })).rejects.toMatchObject({ status: 422 }); // selling is 10.00
    expect((await prisma.shopInventory.findUniqueOrThrow({ where: { id: inv.id } })).sellingPrice.toString()).toBe("10");
  });

  it("cannot edit another shop's product or an archived one", async () => {
    const mine = await makeShop(); const theirs = await makeShop(); const inv = await makeInventory(theirs.shop.id, (await makeProduct()).id, 5);
    await expect(updateShopProduct(mine.shop.id, mine.user.id, inv.id, { minLevel: 1 })).rejects.toMatchObject({ status: 404 });
    await prisma.shopInventory.update({ where: { id: inv.id }, data: { isArchived: true } });
    await expect(updateShopProduct(theirs.shop.id, theirs.user.id, inv.id, { minLevel: 1 })).rejects.toMatchObject({ status: 404 });
  });
});
