export type Role = "SHOP_OWNER" | "SUPPLIER" | "ADMIN";
export interface User { id: string; name: string; email?: string; role: Role; status: "PENDING" | "ACTIVE" | "SUSPENDED" | "REJECTED" }
export interface Paged<T> { total: number; page: number; pageSize: number; items: T[] }
export type StockStatus = "OK" | "REORDER" | "LOW" | "OUT_OF_STOCK";
export type Risk = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
export interface Category { id: string; name: string }
export interface ProductRow { inventoryId: string; productId: string; sku: string; barcode: string | null; name: string; category: string; unit: string; perishable: boolean; costPrice: string; sellingPrice: string; quantity: number; minLevel: number; reorderPoint: number; expiryWarnDays: number; status: StockStatus; updatedAt: string }
export interface InventoryRow { inventoryId: string; sku: string; name: string; perishable: boolean; quantity: number; reserved: number; available: number; minLevel: number; reorderPoint: number; status: StockStatus; sellableQuantity?: number; expiredQuantity?: number; updatedAt: string }
export interface Movement { id: string; type: string; delta: number; balanceAfter: number; reason: string; createdAt: string }
export interface SaleRow { id: string; total: string; soldAt: string; items: { id: string; quantity: number; unitPrice: string; lineTotal: string; inventory: { product: { name: string; sku: string } } }[] }
export interface NotificationRow { id: string; title: string; body: string; type: string; readAt: string | null; createdAt: string }
export interface Summary {
  activeProducts: number; totalUnits: number; inventoryValuation: string; todaySales: { total: string; count: number };
  stock: { low: number; outOfStock: number; needsReorder: number }; pendingOrders: number; pendingRecommendations: number;
  salesTrend: { date: string; total: string }[]; topSelling: { name: string; sku: string; unitsSold: number }[];
  slowMoving: { name: string; sku: string; onHand: number; unitsSold30d: number }[]; recentSales: { id: string; total: string; soldAt: string; lines: number }[];
  notifications: { unread: number; items: NotificationRow[] };
}
export interface Recommendation {
  id: string; productId: string; recommendedQty: number; adjustedQty: number | null; risk: Risk; explanation: string; status: "PENDING" | "ADJUSTED" | "CONFIRMED" | "DISMISSED" | "ORDERED";
  generatedAt: string; product: { id: string; name: string; sku: string } | null; supplier: { id: string; name: string } | null;
  assumptions: {
    generatedAt: string; methodVersion: string; suggestedOrderDate: string;
    inputs: { onHand: number; effectiveAvailable: number; incomingQuantity: number; dailyDemand: number; dailyDemandStd: number; leadTimeDays: number; reviewPeriodDays: number; historyDaysUsed: number; serviceLevelZ: number };
    forecast: {
      method: string; forecastDates?: string[];
      dailyForecast?: number[]; horizonDays: number; totalDemand: number; validation: { method: string; mae: number | null; rmse: number | null }[]; fallbackReason: string | null
    };
    stockout: { daysRemaining: number | null; beforeReplenishment: boolean; risk: string; explanation: string };
    reorder: { quantity: number; safetyStock: number; demandOverHorizon: number; suggestedOrderInDays: number };
    supplier: { name: string; unitPrice: string; leadTimeDays: number; minOrderQty: number; availableQuantity: number; rank?: number; score?: number } | null;
    perishable?: { sellableQuantity: number; expiredQuantity: number; projectedWaste: number };
  };
}
export interface OrderRow { id: string; number: string; status: "DRAFT" | "SUBMITTED" | "ACCEPTED" | "REJECTED" | "PROCESSING" | "SHIPPED" | "DELIVERED" | "CANCELLED"; total: string; createdAt: string; rejectionReason: string | null; receivedAt: string | null; supplier: { id: string; name: string } }
export interface OrderDetail extends OrderRow {
  items: { id: string; quantity: number; unitPrice: string; lineTotal: string; expiryDate: string | null; lotCode: string | null; product: { sku: string; name: string; perishable: boolean } | null }[];
  deliveries: { id: string; reference: string; status: string; estimatedAt: string | null; tracking: string | null }[]; history: { id: string; from: string | null; to: string; note: string | null; at: string }[];
}

export interface SupplierDashboard {
  listedProducts: number; activeListings: number; incomingOrders: number; awaitingAcceptance: number; processing: number; shipped: number; completed: number; deliveredValue: string;
  lowStock: { id: string; quantity: number; product: { name: string; sku: string } }[]; recentActivity: { id: string; action: string; createdAt: string; entityId: string | null }[];
}
export interface Listing { id: string; productId: string; unitPrice: string; quantity: number; leadTimeDays: number; minOrderQty: number; isActive: boolean; product: { sku: string; name: string } }
export interface CatalogItem { id: string; sku: string; name: string; perishable: boolean; category: { name: string } }
export interface SupplierOrderRow { id: string; number: string; status: OrderRow["status"]; total: string; createdAt: string; shop: { id: string; name: string } }
export interface SupplierOrderDetail extends Omit<OrderDetail, "supplier"> { shop: { id: string; name: string; address: string | null } }
export interface DeliveryRow { id: string; reference: string; status: string; dispatchedAt: string | null; estimatedAt: string | null; deliveredAt: string | null; tracking: string | null; order: { id: string; number: string; status: string } }

export type AccountStatus = "PENDING" | "ACTIVE" | "SUSPENDED" | "REJECTED";
export interface AdminDashboard {
  shops: number; suppliers: number; pendingVerifications: { shops: number; suppliers: number }; listedProducts: { activeOffers: number; catalogProducts: number };
  orders30d: Record<string, number>; sales30d: { count: number; total: string }; services: { forecasting: "ok" | "down" };
  alerts: { level: "warning" | "critical"; message: string }[]; usageTrend: { date: string; orders: number; sales: number }[];
  recentActivity: { id: string; action: string; entity: string; createdAt: string; actor: string }[];
}
export interface AdminUserRow { id: string; name: string; email: string; role: Role; status: AccountStatus; createdAt: string; business: { name: string; address: string | null; note: string | null } | null }
export interface AdminUserDetail extends AdminUserRow { orders: number; history: { id: string; action: string; createdAt: string; actor: string; metadata: unknown }[] }
export interface AdminOrderRow { id: string; number: string; status: OrderRow["status"]; total: string; createdAt: string; shop: string; supplier: string }
export interface AuditRow { id: string; action: string; entity: string; entityId: string | null; createdAt: string; actor: string; metadata: unknown }
export interface AdminCategory { id: string; name: string; products: number }
export interface AdminProduct { id: string; sku: string; barcode: string | null; name: string; unit: string; perishable: boolean; isActive: boolean; category: { id: string; name: string }; shops: number; listings: number }

export interface OfferRow {
  offerId: string; supplierId: string; supplierName: string; verified: boolean; unitPrice: string; availableQuantity: number; minOrderQty: number; leadTimeDays: number; reliability: number | null; distanceKm: number | null;
  rank?: number; score?: number; factorScores?: Record<string, number>; contributions?: Record<string, number>; explanation?: string;
}
export interface OfferResult { ranking: { available: true; effectiveWeights: Record<string, number>; notes: string[] } | { available: false; reason: string }; offers: OfferRow[] }
export interface SupplierRow {
  id: string;
  name: string;
  address: string | null;
  verified: boolean;
  reliability: number | null;
  availableProducts: number;
  hasStock: boolean;
}
export interface SupplierProfile extends Omit<SupplierRow, "availableProducts" | "hasStock"> { products: { id: string; unitPrice: string; quantity: number; leadTimeDays: number; minOrderQty: number; product: { id: string; sku: string; name: string } }[] }

export type Granularity = "day" | "week" | "month";
export interface SalesReport { granularity: Granularity; totals: { revenue: string; units: number; transactions: number }; series: { period: string; revenue: string; units: number; transactions: number }[] }
export interface InventoryValue { units: number; costValue: string; retailValue: string; potentialMargin: string; byCategory: { category: string; costValue: string }[] }
export interface ProductPerformance { top: { name: string; sku: string; units: number; revenue: string }[]; slow: { name: string; sku: string; onHand: number; units: number }[] }
export interface StockoutReport { total: number; currentlyOut: number; items: { name: string; sku: string; count: number; lastAt: string }[] }
export interface SupplierPerf { supplier: string; orders: number; delivered: number; rejected: number; cancelled: number; spend: string; avgDaysToReceive: number | null; fulfilmentRate: number | null }
export interface OrderTrend { granularity: Granularity; byStatus: Record<string, number>; series: { period: string; orders: number; spend: string }[] }
export interface ForecastActual {
  actual: { date: string; units: number }[]; forecast: { generatedAt: string; method: string; values: { date: string; units: number }[] } | null;
  evaluation: { forecastsEvaluated: number; daysEvaluated: number; mae: number | null; rmse: number | null; byMethod: { method: string; forecasts: number; days: number; mae: number | null; rmse: number | null }[] } | null;
}
