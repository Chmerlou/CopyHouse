import { NextRequest } from "next/server";
import type { operations } from "@/shared/api/schema-v2";
import { apiError } from "@/shared/auth/http";
import { apiBaseUrl, dataSource, getCurrentUser, SESSION_COOKIE } from "@/shared/auth/server";

type ReadyEmail = operations["getReadyEmail"]["responses"][200]["content"]["application/json"];

export async function GET(request: NextRequest, { params }: { params: Promise<{ orderId: string }> }) {
  if (dataSource !== "live") return apiError("NOT_FOUND", "Письмо недоступно", 404);
  const user = await getCurrentUser();
  if (!user) return apiError("UNAUTHORIZED", "Требуется авторизация", 401);
  if (user.role !== "CLIENT") return apiError("FORBIDDEN", "Недостаточно прав", 403);

  const { orderId } = await params;
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  try {
    const response = await fetch(`${apiBaseUrl}/orders/${encodeURIComponent(orderId)}/ready-email`, {
      headers: { authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    if (!response.ok) return Response.json(await response.json(), { status: response.status });
    const email = await response.json() as ReadyEmail;
    return new Response(`От: ${email.sender}\nКому: ${email.recipientEmail}\nТема: ${email.subject}\n\n${email.body}\n`, {
      headers: { "Content-Type": "text/plain; charset=utf-8", "X-Content-Type-Options": "nosniff", "Cache-Control": "no-store" },
    });
  } catch {
    return apiError("INTERNAL_ERROR", "Не удалось открыть письмо", 500);
  }
}
