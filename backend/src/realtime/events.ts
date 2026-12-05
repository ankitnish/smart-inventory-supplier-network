
import { getIO } from "./socket";

export const REALTIME_EVENTS = {
  NOTIFICATION_CREATED: "notification:created",
  INVENTORY_UPDATED: "inventory:updated",
  INVENTORY_LOW_STOCK: "inventory:low-stock",
  INVENTORY_STOCKOUT_RISK: "inventory:stockout-risk",
  PURCHASE_ORDER_CREATED: "purchase-order:created",
  PURCHASE_ORDER_STATUS_UPDATED: "purchase-order:status-updated",
  DELIVERY_STATUS_UPDATED: "delivery:status-updated",
  ACCOUNT_STATUS_UPDATED: "account:status-updated",
  SUPPLIER_UPDATED: "supplier:updated",
} as const;

export type RealtimeEvent =
  (typeof REALTIME_EVENTS)[keyof typeof REALTIME_EVENTS];

type EventPayload = Record<string, unknown>;

function emitToRoom(
  room: string,
  event: RealtimeEvent,
  payload: EventPayload = {}
): void {
  const io = getIO();

  if (!io) return;

  io.to(room).emit(event, {
    ...payload,
    timestamp: new Date().toISOString(),
  });
}

export function emitToUser(
  userId: string,
  event: RealtimeEvent,
  payload: EventPayload = {}
): void {
  emitToRoom(`user:${userId}`, event, payload);
}

export function emitToShop(
  shopId: string,
  event: RealtimeEvent,
  payload: EventPayload = {}
): void {
  emitToRoom(`shop:${shopId}`, event, payload);
}

export function emitToSupplier(
  supplierId: string,
  event: RealtimeEvent,
  payload: EventPayload = {}
): void {
  emitToRoom(`supplier:${supplierId}`, event, payload);
}

export function emitToAdmin(
  event: RealtimeEvent,
  payload: EventPayload = {}
): void {
  emitToRoom("admin", event, payload);
}
