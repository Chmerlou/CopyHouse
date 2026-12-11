import type { components } from "./schema-v2";

type Order = components["schemas"]["OrderClient"];
type PaymentStatus = components["schemas"]["PaymentStatus"];
type OrderUpdate = Pick<Order, "status" | "revision" | "updatedAt" | "total" | "bindingType" |
  "bindingPrice" | "commissionBps" | "commissionAmount"> & { orderId: string };

export type ClientOrderUpdate = OrderUpdate & {
  printPoint: Pick<Order["printPoint"], "name" | "address">;
  paymentStatus: Exclude<PaymentStatus, "PENDING"> | null;
  pickupCode?: string;
};

export type PointOrderUpdate = OrderUpdate & {
  printPointId: string;
  printPoint: Pick<Order["printPoint"], "name">;
};

export type RealtimeEvents = {
  "order.snapshot": (order: ClientOrderUpdate) => void;
  "order.status.changed": (order: ClientOrderUpdate) => void;
  "notification.ready": (notice: Pick<ClientOrderUpdate, "orderId" | "revision" | "printPoint"> & { pickupCode: string }) => void;
  "point.orders.snapshot": (snapshot: { channel: "point-orders"; orders: PointOrderUpdate[] }) => void;
  "point.order.updated": (order: PointOrderUpdate) => void;
};

export type SubscribeRequest =
  | { channel: "order"; orderId: string; lastRevision: number }
  | { channel: "point-orders"; lastRevision: number };
