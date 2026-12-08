import { NextRequest, NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({ getCurrentUser: vi.fn() }));
vi.mock("@/shared/auth/server", () => ({ apiBaseUrl: "http://backend/api", dataSource: "mock", getCurrentUser: auth.getCurrentUser, SESSION_COOKIE: "copyhouse_session" }));
vi.mock("@/shared/auth/http", () => ({
  apiError: (code: string, message: string, status = 400) => NextResponse.json({ statusCode: status, code, message }, { status }),
  readJson: async (request: Request) => request.json(),
}));

import { POST as quote } from "./quotes/route";
import { POST as createOrder } from "./orders/route";
import { POST as payOrder } from "./orders/[orderId]/pay/route";
import { POST as createReview } from "./orders/[orderId]/reviews/route";
import { GET as listReviews } from "./print-points/[printPointId]/reviews/route";
import { mockOrderStore, resetMockOrderStore } from "./orders/mock-store";
import { orderFixtures } from "@/shared/api/contract-fixtures";

function post(url: string, body: unknown, headers?: HeadersInit) {
  return new NextRequest(url, { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json", ...headers } });
}

describe("mock order flow e2e", () => {
  beforeEach(() => {
    resetMockOrderStore();
    auth.getCurrentUser.mockResolvedValue({ id: "client-one", email: "client@copyhouse.test", role: "CLIENT", city: "Москва" });
  });

  it("goes from quote through one-file order to paid", async () => {
    const quoteResponse = await quote(post("http://localhost/api/quotes", { documentId: "document-one", colorMode: "BW", copies: 1 }));
    const calculated = await quoteResponse.json();
    const key = "2ca645e3-a7e9-42af-80ff-e845d2d8bc18";
    const orderResponse = await createOrder(post("http://localhost/api/orders", { quoteId: calculated.id, printPointId: calculated.offers[0].printPointId }, { "Idempotency-Key": key }));
    const order = await orderResponse.json();
    const duplicateResponse = await createOrder(post("http://localhost/api/orders", { quoteId: calculated.id, printPointId: calculated.offers[0].printPointId }, { "Idempotency-Key": key }));
    const paidResponse = await payOrder(post(`http://localhost/api/orders/${order.id}/pay`, { outcome: "SUCCESS" }), { params: Promise.resolve({ orderId: order.id }) });
    const paid = await paidResponse.json();

    expect(orderResponse.status).toBe(201);
    expect(duplicateResponse.status).toBe(200);
    expect((await duplicateResponse.json()).id).toBe(order.id);
    expect(paid).toEqual(expect.objectContaining({ id: order.id, status: "PAID", payment: { status: "SUCCEEDED", amount: 6000 } }));
  });

  it("keeps failed payment retryable", async () => {
    const calculated = await (await quote(post("http://localhost/api/quotes", { documentId: "document-one", colorMode: "BW", copies: 1 }))).json();
    const order = await (await createOrder(post("http://localhost/api/orders", { quoteId: calculated.id, printPointId: calculated.offers[0].printPointId }, { "Idempotency-Key": "71f5c688-4d2e-4380-a2a2-20cfc52af1c8" }))).json();
    const failed = await (await payOrder(post(`http://localhost/api/orders/${order.id}/pay`, { outcome: "FAILURE" }), { params: Promise.resolve({ orderId: order.id }) })).json();
    const paid = await (await payOrder(post(`http://localhost/api/orders/${order.id}/pay`, { outcome: "SUCCESS" }), { params: Promise.resolve({ orderId: order.id }) })).json();
    expect(failed).toEqual(expect.objectContaining({ status: "CREATED", payment: { status: "FAILED", amount: 6000 } }));
    expect(paid.status).toBe("PAID");
  });

  it("charges for binding once in a single payment", async () => {
    const calculated = await (await quote(post("http://localhost/api/quotes", {
      documentId: "document-one", colorMode: "BW", copies: 2, bindingType: "GLUE",
    }))).json();
    expect(calculated).toMatchObject({ bindingType: "GLUE", bindingPrice: 15000 });
    expect(calculated.offers[0]).toMatchObject({ printSubtotal: 12000, total: 27000 });

    const order = await (await createOrder(post("http://localhost/api/orders", {
      quoteId: calculated.id, printPointId: calculated.offers[0].printPointId,
    }, { "Idempotency-Key": "a28cf78f-12b8-4533-8de6-e6e3aa7ebc97" }))).json();
    expect(order).toMatchObject({ bindingType: "GLUE", bindingPrice: 15000, subtotal: 12000, total: 27000 });
    const paid = await (await payOrder(post(`http://localhost/api/orders/${order.id}/pay`, { outcome: "SUCCESS" }), {
      params: Promise.resolve({ orderId: order.id }),
    })).json();
    expect(paid.payment).toEqual({ status: "SUCCEEDED", amount: 27000 });
  });

  it("only lets the owner publish one review after pickup without changing the order", async () => {
    const issued = { ...orderFixtures[4], revision: 6 };
    const action = (rating: number, text?: string) => createReview(
      post(`http://localhost/api/orders/${issued.id}/reviews`, { rating, text }),
      { params: Promise.resolve({ orderId: issued.id }) },
    );
    expect(await (await action(4)).json()).toMatchObject({ code: "ORDER_NOT_OWNER" });

    mockOrderStore.orders.set(issued.id, { ownerId: "client-one", order: { ...issued, status: "READY" } });
    expect(await (await action(4)).json()).toMatchObject({ code: "REVIEW_TOO_EARLY" });
    mockOrderStore.orders.set(issued.id, { ownerId: "client-one", order: issued });
    expect(await (await action(1.5)).json()).toMatchObject({
      code: "VALIDATION_ERROR", details: [{ field: "rating", message: "Оцените точку от 1 до 5" }],
    });
    expect(await (await action(4, "<".repeat(1001))).json()).toMatchObject({
      code: "VALIDATION_ERROR", details: [{ field: "text", message: "Текст отзыва не длиннее 1000 символов" }],
    });

    const responses = await Promise.all([action(4, " <Аккуратно> "), action(4, " <Аккуратно> ")]);
    expect(responses.map(({ status }) => status).sort()).toEqual([201, 409]);
    expect(await responses.find(({ status }) => status === 409)!.json()).toMatchObject({ code: "REVIEW_ALREADY_EXISTS" });
    expect(mockOrderStore.orders.get(issued.id)?.order).toEqual(issued);

    auth.getCurrentUser.mockResolvedValue(null);
    const printPointId = issued.printPoint.id;
    const list = await listReviews(new NextRequest(`http://localhost/api/print-points/${printPointId}/reviews?city=Москва`), {
      params: Promise.resolve({ printPointId }),
    });
    expect(list.status).toBe(200);
    expect((await list.json()).items).toEqual([{ rating: 4, text: "Аккуратно", createdAt: expect.any(String) }]);
  });

  it("does not let another client create an order from a foreign quote", async () => {
    const calculated = await (await quote(post("http://localhost/api/quotes", { documentId: "document-one", colorMode: "BW", copies: 1 }))).json();
    auth.getCurrentUser.mockResolvedValue({ id: "client-two", email: "other@copyhouse.test", role: "CLIENT", city: "Москва" });
    const response = await createOrder(post("http://localhost/api/orders", { quoteId: calculated.id, printPointId: calculated.offers[0].printPointId }, { "Idempotency-Key": "b456ec6d-5877-430c-986b-e7346a81198a" }));
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual(expect.objectContaining({ code: "QUOTE_NOT_OWNER" }));
  });
});
