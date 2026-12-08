import { NextRequest, NextResponse } from "next/server";
import type { components } from "@/shared/api/schema-v2";
import { printPointFixtures, printProviderFixture, providerPointFixtures } from "@/shared/api/contract-fixtures";
import { fieldError } from "@/shared/auth/field-error";
import { apiError } from "@/shared/auth/http";
import { dataSource, getCurrentUser } from "@/shared/auth/server";
import { mockOrderStore } from "../../../orders/mock-store";

export async function GET(request: NextRequest, { params }: { params: Promise<{ printPointId: string }> }) {
  if (dataSource !== "mock") return apiError("NOT_FOUND", "Ресурс не найден", 404);
  const [user, { printPointId }] = await Promise.all([getCurrentUser(), params]);
  if (user?.role === "ADMIN") return apiError("FORBIDDEN", "Недостаточно прав", 403);

  const query = request.nextUrl.searchParams;
  const city = (user?.city ?? query.get("city"))?.trim().toLocaleLowerCase("ru");
  if (!user && !city) return fieldError("city", "Укажите город");
  const page = Number(query.get("page") ?? 1);
  const limit = Number(query.get("limit") ?? 20);
  if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
    return apiError("VALIDATION_ERROR", "Проверьте заполненные поля", 400);
  }
  const point = printPointFixtures.find(({ id }) => id === printPointId);
  const ownsPoint = user?.id === printProviderFixture.id && providerPointFixtures.some(({ id }) => id === printPointId);
  if (!point || (!ownsPoint && point.city.toLocaleLowerCase("ru") !== city)) {
    return apiError("PRINT_POINT_NOT_FOUND", "Точка печати не найдена", 404);
  }

  const reviews = [...mockOrderStore.reviews.values()]
    .filter((review) => review.printPointId === printPointId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id));
  const start = (page - 1) * limit;
  const result = {
    items: reviews.slice(start, start + limit).map(({ rating, text, createdAt }) => ({ rating, text, createdAt })),
    pagination: { page, limit, totalItems: reviews.length, totalPages: Math.ceil(reviews.length / limit) },
  } satisfies components["schemas"]["ReviewList"];
  return NextResponse.json(result);
}
