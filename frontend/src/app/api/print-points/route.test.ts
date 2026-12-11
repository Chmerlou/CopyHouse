import { NextRequest, NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { printPointFixtures } from "@/shared/api/contract-fixtures";

const auth = vi.hoisted(() => ({
  getCurrentUser: vi.fn(),
}));

vi.mock("@/shared/auth/server", () => ({
  apiBaseUrl: "http://127.0.0.1:3001/api",
  dataSource: "mock",
  getCurrentUser: auth.getCurrentUser,
  SESSION_COOKIE: "copyhouse_session",
}));

vi.mock("@/shared/auth/http", () => ({
  apiError: (code: string, message: string, status = 400) => NextResponse.json(
    { statusCode: status, code, message },
    { status },
  ),
}));

import { GET } from "./route";

describe("GET /api/print-points", () => {
  beforeEach(() => auth.getCurrentUser.mockReset());

  it("returns the public catalog to a guest", async () => {
    auth.getCurrentUser.mockResolvedValue(null);

    const response = await GET(new NextRequest("http://localhost/api/print-points"));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      items: [
        { ...printPointFixtures[0], ratingCount: 3, ratingAvgHundredths: 467 },
        { ...printPointFixtures[1], ratingCount: 1, ratingAvgHundredths: 500 },
        ...printPointFixtures.slice(2).map((point) => ({ ...point, ratingCount: 0 })),
      ],
      pagination: {
        page: 1,
        limit: 20,
        totalItems: 5,
        totalPages: 1,
      },
    });
  });

  it("returns a paginated catalog for the profile city", async () => {
    auth.getCurrentUser.mockResolvedValue({
      id: "client-id",
      email: "client@copyhouse.test",
      role: "CLIENT",
      city: "Москва",
    });

    const response = await GET(new NextRequest("http://localhost/api/print-points?limit=2"));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.items).toMatchObject(printPointFixtures.slice(0, 2));
    expect(body.items).toHaveLength(2);
    expect(body.pagination).toEqual({
      page: 1,
      limit: 2,
      totalItems: 5,
      totalPages: 3,
    });
  });

  it("returns an empty list when the profile city has no points", async () => {
    auth.getCurrentUser.mockResolvedValue({
      id: "client-id",
      email: "client@copyhouse.test",
      role: "CLIENT",
      city: "Калуга",
    });

    const response = await GET(new NextRequest("http://localhost/api/print-points"));

    expect(await response.json()).toEqual({
      items: [],
      pagination: {
        page: 1,
        limit: 20,
        totalItems: 0,
        totalPages: 0,
      },
    });
  });

  it.each([
    "page=0",
    "page=1.5",
    "limit=0",
    "limit=101",
    "q=",
    `q=${"a".repeat(201)}`,
  ])("rejects an invalid query: %s", async (query) => {
    auth.getCurrentUser.mockResolvedValue({
      id: "client-id",
      email: "client@copyhouse.test",
      role: "CLIENT",
      city: "Москва",
    });

    const response = await GET(new NextRequest(`http://localhost/api/print-points?${query}`));

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual(expect.objectContaining({
      code: "VALIDATION_ERROR",
      message: "Проверьте заполненные поля",
    }));
  });
});
