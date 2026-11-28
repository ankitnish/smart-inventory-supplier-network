import { Decimal } from "@prisma/client/runtime/library";
import { prisma } from "../../services/prisma";
import { HttpError } from "../../utils/http";

export interface ShopProductPatch { costPrice?: string; sellingPrice?: string; minLevel?: number; reorderPoint?: number; expiryWarnDays?: number }

/**
 * Edits the shop's own pricing and stock thresholds for a product. Catalog facts (name, SKU, category,
 * perishable) belong to the shared catalog and are changed only by an administrator.
 */
export async function updateShopProduct(shopId: string, actorId: string, inventoryId: string, patch: ShopProductPatch) {
  return prisma.$transaction(async (tx) => {
    const row = await tx.shopInventory.findFirst({ where: { id: inventoryId, shopId, isArchived: false } }); // shop scope blocks other shops' products
    if (!row) throw new HttpError(404, "Product not found", "NOT_FOUND");
    const cost = new Decimal(patch.costPrice ?? row.costPrice), selling = new Decimal(patch.sellingPrice ?? row.sellingPrice);
    if (selling.lt(cost)) throw new HttpError(422, "Selling price is below cost price", "PRICE_BELOW_COST");
    const data = { costPrice: patch.costPrice, sellingPrice: patch.sellingPrice, minLevel: patch.minLevel, reorderPoint: patch.reorderPoint, expiryWarnDays: patch.expiryWarnDays };
    const updated = await tx.shopInventory.update({ where: { id: inventoryId }, data });
    await tx.auditLog.create({ data: { actorId, action: "product.update", entity: "ShopInventory", entityId: inventoryId, metadata: {
      before: { costPrice: row.costPrice.toString(), sellingPrice: row.sellingPrice.toString(), minLevel: row.minLevel, reorderPoint: row.reorderPoint, expiryWarnDays: row.expiryWarnDays },
      after: { costPrice: updated.costPrice.toString(), sellingPrice: updated.sellingPrice.toString(), minLevel: updated.minLevel, reorderPoint: updated.reorderPoint, expiryWarnDays: updated.expiryWarnDays } } } });
    return updated;
  });
}
