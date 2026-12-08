import { act, cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { SprintPreview } from "./sprint-preview";

const sockets = vi.hoisted(() => [] as MockSocket[]);
vi.mock("socket.io-client", () => ({ io: () => {
  const socket = new MockSocket();
  sockets.push(socket);
  return socket;
} }));

class MockSocket {
  listeners = new Map<string, (payload?: unknown) => void>();
  emit = vi.fn();
  connect = vi.fn();
  disconnect = vi.fn();
  removeAllListeners = () => this.listeners.clear();

  on(event: string, handler: (payload?: unknown) => void) {
    this.listeners.set(event, handler);
  }

  receive(event: string, payload?: unknown) {
    this.listeners.get(event)?.(payload);
  }
}

const orderId = "b50fd71b-f479-49d5-9205-c8337092f3dd";
const secondId = "a3f2a765-d995-4f34-955d-a024a803a9b5";
const fields = {
  updatedAt: "2026-12-09T08:00:00.000Z",
  total: 25000,
  bindingType: "GLUE",
  bindingPrice: 15000,
  commissionBps: 0,
  commissionAmount: 0,
};
const clientOrder = {
  ...fields, orderId, revision: 1, status: "CREATED", paymentStatus: null,
  printPoint: { name: "CopyHouse", address: "ул. Кирова, 12" },
};
const pointOrder = {
  ...fields, orderId, revision: 3, status: "PAID",
  printPointId: "ae3b39f1-0c53-47c0-8497-60a67230a335", printPoint: { name: "CopyHouse" },
};

afterEach(() => {
  cleanup();
  sockets.length = 0;
});

it("updates the client order, including payment failure and the pickup code, by revision", () => {
  render(<SprintPreview />);
  const [client, point] = sockets;
  const customer = within(screen.getByRole("region", { name: "Заказ клиента" }));
  const queue = within(screen.getByRole("region", { name: "Входящие заказы точки" }));
  act(() => {
    client.receive("connect");
    client.receive("order.snapshot", clientOrder);
    point.receive("connect");
    point.receive("point.orders.snapshot", { channel: "point-orders", orders: [] });
    client.receive("order.status.changed", { ...clientOrder, revision: 2, paymentStatus: "FAILED" });
  });
  expect(client.emit).toHaveBeenCalledWith("subscribe", { channel: "order", orderId, lastRevision: 0 });
  expect(point.emit).toHaveBeenCalledWith("subscribe", { channel: "point-orders", lastRevision: 0 });
  expect(customer.getByText("Оплата не прошла")).toBeVisible();
  expect(queue.getByText("Новых заказов нет")).toBeVisible();

  act(() => client.receive("order.status.changed", {
    ...clientOrder, revision: 4, status: "READY", paymentStatus: "SUCCEEDED", pickupCode: "481059",
  }));
  const timeline = customer.getByRole("list", { name: "Этапы заказа" });
  expect(within(timeline).getByText("К выдаче")).toHaveAttribute("aria-current", "step");
  expect(customer.getByText("481059")).toBeVisible();
  expect(screen.queryByText(/Заказ готов\. Заберите/)).not.toBeInTheDocument();
  const badge = customer.getByText("Готов к выдаче");
  act(() => {
    client.receive("order.status.changed", { ...clientOrder, revision: 4, status: "PRINTING" });
    client.receive("order.status.changed", { ...clientOrder, revision: 3, status: "PAID" });
  });
  expect(customer.getByText("Готов к выдаче")).toBe(badge);

  act(() => {
    client.receive("disconnect");
    client.receive("connect");
    client.receive("order.snapshot", {
      ...clientOrder, revision: 5, status: "ISSUED", paymentStatus: "SUCCEEDED", pickupCode: "481059",
    });
  });
  expect(client.emit).toHaveBeenLastCalledWith("subscribe", { channel: "order", orderId, lastRevision: 4 });
  expect(within(timeline).getByText("Выдан")).toHaveAttribute("aria-current", "step");
  expect(customer.getByText("481059")).toBeVisible();
});

it("upserts visible point orders and replaces the list with the current snapshot after reconnecting", () => {
  render(<SprintPreview />);
  const [client, point] = sockets;
  const queue = within(screen.getByRole("region", { name: "Входящие заказы точки" }));
  act(() => {
    client.receive("connect");
    client.receive("order.snapshot", clientOrder);
    point.receive("connect");
    point.receive("point.orders.snapshot", { channel: "point-orders", orders: [pointOrder] });
    point.receive("point.order.updated", { ...pointOrder, orderId: secondId, status: "CREATED" });
  });
  expect(queue.getAllByRole("listitem")).toHaveLength(1);
  act(() => {
    point.receive("point.order.updated", { ...pointOrder, orderId: secondId });
    point.receive("point.order.updated", { ...pointOrder, revision: 4, status: "PRINTING" });
    point.receive("point.order.updated", { ...pointOrder, revision: 3, status: "PAID" });
  });
  expect(queue.getAllByRole("listitem")).toHaveLength(2);
  expect(queue.getByText("Печатается")).toBeVisible();
  act(() => point.receive("disconnect"));
  expect(screen.getByText(/Связь прервана/)).toBeVisible();
  expect(queue.getAllByRole("listitem")).toHaveLength(2);
  act(() => {
    point.receive("connect");
    point.receive("point.orders.snapshot", {
      channel: "point-orders", orders: [{ ...pointOrder, revision: 6, status: "ISSUED" }],
    });
  });
  expect(queue.getAllByRole("listitem")).toHaveLength(1);
  expect(queue.getByText("Выдан")).toBeVisible();
  expect(queue.queryByText(/a3f2a765/)).not.toBeInTheDocument();
});
