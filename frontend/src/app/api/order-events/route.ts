import { NextRequest } from "next/server";
import { io, type Socket } from "socket.io-client";
import type { RealtimeEvents, SubscribeRequest } from "@/shared/api/realtime";
import { apiError } from "@/shared/auth/http";
import { apiBaseUrl, dataSource, getCurrentUser, SESSION_COOKIE } from "@/shared/auth/server";

type UpstreamEvents = RealtimeEvents & { error: () => void };
type ClientEvents = { subscribe: (request: SubscribeRequest) => void };

export async function GET(request: NextRequest) {
  if (dataSource !== "live") return apiError("NOT_FOUND", "Ресурс не найден", 404);
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  const user = token ? await getCurrentUser() : null;
  if (!user) return apiError("UNAUTHORIZED", "Требуется авторизация", 401);

  const orderId = request.nextUrl.searchParams.get("orderId");
  if (orderId !== null && !/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(orderId)) {
    return apiError("NOT_FOUND", "Заказ не найден", 404);
  }
  if (user.role !== (orderId ? "CLIENT" : "PrintProvider")) {
    return apiError("FORBIDDEN", "Недостаточно прав", 403);
  }

  const url = new URL("/realtime", apiBaseUrl).toString();
  const encoder = new TextEncoder();
  let stop = () => {};
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const socket: Socket<UpstreamEvents, ClientEvents> = io(url, {
        auth: { token }, autoConnect: false, transports: ["websocket"], timeout: 5000,
      });
      let closed = false;
      let revision = 0;
      function send(frame: string) {
        if (!closed) controller.enqueue(encoder.encode(frame));
      }
      const ping = setInterval(() => send(": keepalive\n\n"), 20_000);
      stop = () => {
        if (closed) return;
        closed = true;
        clearInterval(ping);
        request.signal.removeEventListener("abort", close);
        socket.disconnect();
      };
      function close() {
        if (closed) return;
        stop();
        controller.close();
      }

      socket.on("connect", () => socket.emit("subscribe", orderId
        ? { channel: "order", orderId, lastRevision: revision }
        : { channel: "point-orders", lastRevision: 0 }));
      socket.on("disconnect", () => send("event: disconnected\ndata: 1\n\n"));
      socket.on("error", () => {
        send("event: unavailable\ndata: 1\n\n");
        close();
      });
      // These frames only trigger authorized reads. Order and payment data stay in their REST routes.
      const refresh = () => send("data: 1\n\n");
      if (orderId) {
        socket.on("order.snapshot", (order) => {
          if (order?.orderId !== orderId || !Number.isSafeInteger(order.revision)) return;
          revision = Math.max(revision, order.revision);
          refresh();
        });
        socket.on("order.status.changed", (order) => {
          if (order?.orderId !== orderId || !Number.isSafeInteger(order.revision) || order.revision <= revision) return;
          revision = order.revision;
          refresh();
        });
        socket.on("notification.ready", (notice) => {
          if (notice?.orderId !== orderId || !Number.isSafeInteger(notice.revision) || notice.revision < revision) return;
          send(`event: notification.ready\ndata: ${notice.revision}\n\n`);
        });
      } else {
        socket.on("point.orders.snapshot", refresh);
        socket.on("point.order.updated", refresh);
      }

      request.signal.addEventListener("abort", close, { once: true });
      if (request.signal.aborted) close();
      else {
        send(": connected\n\n");
        socket.connect();
      }
    },
    cancel() { stop(); },
  });

  return new Response(stream, { headers: {
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache, no-transform",
    "X-Accel-Buffering": "no",
  } });
}
