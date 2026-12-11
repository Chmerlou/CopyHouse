import { NextRequest, NextResponse } from "next/server";
import type { components } from "@/shared/api/schema-v2";
import { fieldError } from "@/shared/auth/field-error";
import { apiError } from "@/shared/auth/http";
import { apiBaseUrl, dataSource, getCurrentUser, SESSION_COOKIE } from "@/shared/auth/server";
import { getMockPointReviews, getMockReviewPoint } from "../../mock-reviews";

export async function GET(request: NextRequest, { params }: { params: Promise<{ printPointId: string }> }) {
  const { printPointId } = await params;
  if (dataSource === "live") {
    const token = request.cookies.get(SESSION_COOKIE)?.value;
    const url = `${apiBaseUrl}/print-points/${encodeURIComponent(printPointId)}/reviews${request.nextUrl.search}`;
    try {
      const backend = await fetch(url, {
        headers: token ? { authorization: `Bearer ${token}` } : undefined,
        cache: "no-store",
      });
      return NextResponse.json(await backend.json(), { status: backend.status });
    } catch {
      return apiError("INTERNAL_ERROR", "Не удалось выполнить операцию", 500);
    }
  }

  const user = await getCurrentUser();
  if (user?.role === "ADMIN") return apiError("FORBIDDEN", "Недостаточно прав", 403);

  const query = request.nextUrl.searchParams;
  const city = (user?.city ?? query.get("city"))?.trim().toLocaleLowerCase("ru");
  if (!user && !city) return fieldError("city", "Укажите город");
  const page = Number(query.get("page") ?? 1);
  const limit = Number(query.get("limit") ?? 20);
  if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
    return apiError("VALIDATION_ERROR", "Проверьте заполненные поля", 400);
  }
  if (!getMockReviewPoint(printPointId, user, city ?? "")) {
    return apiError("PRINT_POINT_NOT_FOUND", "Точка печати не найдена", 404);
  }

  const reviews = getMockPointReviews(printPointId);
  const start = (page - 1) * limit;
  const result = {
    items: reviews.slice(start, start + limit).map(({ rating, text, createdAt }) => ({ rating, text, createdAt })),
    pagination: { page, limit, totalItems: reviews.length, totalPages: Math.ceil(reviews.length / limit) },
  } satisfies components["schemas"]["ReviewList"];
  return NextResponse.json(result);
}
