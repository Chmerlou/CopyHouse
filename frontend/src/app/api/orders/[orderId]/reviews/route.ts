import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { fieldError } from "@/shared/auth/field-error";
import { apiError, readJson } from "@/shared/auth/http";
import { dataSource, getCurrentUser } from "@/shared/auth/server";
import {
  ratingPrompt, reviewAlreadyExists, reviewTextLimit, reviewTooEarly, reviewTooLong, type OrderReview,
} from "@/shared/order-review";
import { mockOrderStore } from "../../mock-store";

export async function POST(request: Request, { params }: { params: Promise<{ orderId: string }> }) {
  if (dataSource !== "mock") return apiError("NOT_FOUND", "Ресурс не найден", 404);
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
