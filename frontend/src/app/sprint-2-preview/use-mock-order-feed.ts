import { useEffect, useRef, useState } from "react";
import { io, type Socket } from "socket.io-client";
import type { ClientOrderUpdate, PointOrderUpdate, RealtimeEvents, SubscribeRequest } from "@/shared/api/realtime";
import { orderStatusLabels } from "@/shared/order-status";

const demoOrderId = "b50fd71b-f479-49d5-9205-c8337092f3dd";
type MockCommand = "next" | "payment-failure" | "new-order" | "disconnect" | "reset";
type DemoSocket = Socket<RealtimeEvents, {
  subscribe: (request: SubscribeRequest) => void;
  "demo:command": (command: MockCommand) => void;
}>;

function demoSocket(token: string): DemoSocket {
  return io("http://127.0.0.1:3101/realtime", {
    auth: { token }, autoConnect: false, forceNew: true, transports: ["websocket"],
    reconnectionDelay: 1000, randomizationFactor: 0,
  });
}

function hasOrderFields(update: ClientOrderUpdate | PointOrderUpdate) {
  return update && typeof update.orderId === "string" && update.orderId !== "" &&
    Number.isSafeInteger(update.revision) && update.revision >= 1 &&
    Object.hasOwn(orderStatusLabels, update.status) && Number.isSafeInteger(update.total) &&
    typeof update.updatedAt === "string" && typeof update.printPoint?.name === "string";
}

function isVisibleOrder(update: PointOrderUpdate) {
  // The server selects visible cancellations. Point events carry no payment data.
  return hasOrderFields(update) && update.status !== "CREATED";
}

export function useMockOrderFeed() {
  const [order, setOrder] = useState<ClientOrderUpdate | null>(null);
  const [orders, setOrders] = useState(new Map<string, PointOrderUpdate>());
  const [orderReady, setOrderReady] = useState(false);
  const [pointReady, setPointReady] = useState(false);
  const sockets = useRef<{ client: DemoSocket; point: DemoSocket } | null>(null);

  useEffect(() => {
    const client = demoSocket("demo-client");
    const point = demoSocket("demo-point");
    sockets.current = { client, point };
    let orderRevision = 0;

    function updateOrder(update: ClientOrderUpdate) {
      if (!hasOrderFields(update) || update.orderId !== demoOrderId || update.revision <= orderRevision) return;
      orderRevision = update.revision;
      setOrder(update);
    }

    client.on("connect", () => client.emit("subscribe", { channel: "order", orderId: demoOrderId, lastRevision: orderRevision }));
    client.on("disconnect", () => setOrderReady(false));
    client.on("order.snapshot", (update) => {
      if (!hasOrderFields(update) || update.orderId !== demoOrderId) return;
      updateOrder(update);
      setOrderReady(true);
    });
    client.on("order.status.changed", updateOrder);

    // Revisions belong to orders, so the feed asks for a full snapshot on every subscription.
    point.on("connect", () => point.emit("subscribe", { channel: "point-orders", lastRevision: 0 }));
    point.on("disconnect", () => setPointReady(false));
    point.on("point.orders.snapshot", (snapshot) => {
      if (snapshot?.channel !== "point-orders" || !Array.isArray(snapshot.orders)) return;
      setOrders((previous) => new Map(snapshot.orders.filter(isVisibleOrder).map((update) => {
        const current = previous.get(update.orderId);
        return [update.orderId, current && current.revision > update.revision ? current : update];
      })));
      setPointReady(true);
    });
    point.on("point.order.updated", (update) => {
      if (!isVisibleOrder(update)) return;
      setOrders((previous) => {
        const current = previous.get(update.orderId);
        if (current && current.revision >= update.revision) return previous;
        return new Map(previous).set(update.orderId, update);
      });
    });

    client.connect();
    point.connect();
    return () => {
      sockets.current = null;
      for (const socket of [client, point]) {
        socket.removeAllListeners();
        socket.disconnect();
      }
    };
  }, []);

  function send(command: MockCommand) {
    if (sockets.current?.client.connected) sockets.current.client.emit("demo:command", command);
    if (command === "disconnect" && sockets.current?.point.connected) sockets.current.point.emit("demo:command", command);
  }

  return { order, orders, connected: orderReady && pointReady, send };
}
