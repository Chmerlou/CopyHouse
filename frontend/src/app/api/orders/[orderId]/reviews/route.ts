import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { fieldError } from "@/shared/auth/field-error";
import { apiError, readJson } from "@/shared/auth/http";
import { apiBaseUrl, dataSource, getCurrentUser, SESSION_COOKIE } from "@/shared/auth/server";
import {
  ratingPrompt, reviewAlreadyExists, reviewTextLimit, reviewTooEarly, reviewTooLong, type OrderReview,
} from "@/shared/order-review";
import { mockOrderStore } from "../../mock-store";

export async function POST(request: NextRequest, { params }: { params: Promise<{ orderId: string }> }) {
  const user = await getCurrentUser();
  if (!user) return apiError("UNAUTHORIZED", "Требуется авторизация", 401);
  if (user.role !== "CLIENT") return apiError("FORBIDDEN", "Недостаточно прав", 403);

  const { orderId } = await params;
  const body = await readJson(request);
  const rating = body?.rating;
  if (typeof rating !== "number" || !Number.isInteger(rating) || rating < 1 || rating > 5) {
    return fieldError("rating", ratingPrompt);
  }
  const text = body?.text;
  if (text !== undefined && typeof text !== "string") return fieldError("text", reviewTooLong);
  const trimmed = text?.trim() ?? "";
  if ([...trimmed].length > reviewTextLimit) return fieldError("text", reviewTooLong);

  if (dataSource === "live") {
    const token = request.cookies.get(SESSION_COOKIE)?.value;
    try {
      const backend = await fetch(`${apiBaseUrl}/orders/${encodeURIComponent(orderId)}/reviews`, {
        method: "POST",
        headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
        body: JSON.stringify({ rating, text: trimmed || undefined }),
      });
      return NextResponse.json(await backend.json(), { status: backend.status });
    } catch {
      return apiError("INTERNAL_ERROR", "Не удалось выполнить операцию", 500);
    }
  }

  const stored = mockOrderStore.orders.get(orderId);
  if (!stored || stored.ownerId !== user.id) return apiError("ORDER_NOT_OWNER", "Заказ принадлежит другому пользователю", 404);
  if (stored.order.status !== "ISSUED" || mockOrderStore.reviews.has(orderId)) {
    const issued = stored.order.status === "ISSUED";
    return NextResponse.json({
      statusCode: 409,
      error: "Conflict",
      code: issued ? "REVIEW_ALREADY_EXISTS" : "REVIEW_TOO_EARLY",
      message: issued ? reviewAlreadyExists : reviewTooEarly,
    }, { status: 409 });
  }
  const cleaned = trimmed.replace(/\p{Cc}|[<>]/gu, (character) => character === "\n" ? character : "");
  const review = {
    id: randomUUID(), orderId, printPointId: stored.order.printPoint.id,
    rating, text: cleaned.trim() ? cleaned : null, createdAt: new Date().toISOString(),
  } satisfies OrderReview;
  mockOrderStore.reviews.set(orderId, review);
  return NextResponse.json(review, { status: 201 });
}
