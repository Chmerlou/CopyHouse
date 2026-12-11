import { describe, expect, it, vi } from "vitest";
import { loadOrderQueue } from "./order-queue-data";
import { pointRequest } from "../point-management/backend";

vi.mock("../point-management/backend", () => ({ pointRequest: vi.fn() }));

describe("loadOrderQueue", () => {
  it("merges the v2 status filters before paginating either queue", async () => {
    const orders = {
      PAID: [{ id: "paid", status: "PAID", createdAt: "2026-12-10T10:00:00Z" }],
      PRINTING: [{ id: "printing", status: "PRINTING", createdAt: "2026-12-10T12:00:00Z" }],
      READY: [{ id: "ready", status: "READY", createdAt: "2026-12-10T11:00:00Z" }],
      ISSUED: [{ id: "issued", status: "ISSUED", createdAt: "2026-12-10T13:00:00Z" }],
      CANCELLED: [],
    };
    vi.mocked(pointRequest).mockImplementation(async (path) => {
      const { searchParams } = new URL(path, "http://localhost");
      const status = searchParams.get("status") as keyof typeof orders;
      const items = orders[status];
      return { ok: true, data: { items, pagination: { totalItems: items.length, totalPages: items.length } } };
    });

    const active = await loadOrderQueue("point", "active", 2, 1);
    const completed = await loadOrderQueue("point", "completed", 1, 1);

    expect(active).toMatchObject({ ok: true, data: { items: [orders.READY[0]], pagination: { totalPages: 3 } } });
    expect(completed).toMatchObject({ ok: true, data: { items: orders.ISSUED, pagination: { totalPages: 1 } } });
  });
});
