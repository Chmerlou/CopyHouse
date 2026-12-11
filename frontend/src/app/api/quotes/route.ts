import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import type { components } from "@/shared/api/schema-v2";
import { printPointFixtures } from "@/shared/api/contract-fixtures";
import { fieldError } from "@/shared/auth/field-error";
import { apiError, readJson } from "@/shared/auth/http";
import { bindingOptions } from "@/shared/print-binding";
import {
  apiBaseUrl,
  dataSource,
  getCurrentUser,
  SESSION_COOKIE,
} from "@/shared/auth/server";
import { mockOrderStore } from "@/app/api/orders/mock-store";

export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return apiError("UNAUTHORIZED", "Требуется авторизация", 401);
  if (user.role !== "CLIENT") return apiError("FORBIDDEN", "Недостаточно прав", 403);

  const body = await readJson(request);
  const documentId = body?.documentId;
  const colorMode = body?.colorMode;
  const copies = body?.copies;
  const bindingType = body?.bindingType ?? null;
  if (
    typeof documentId !== "string"
    || !documentId.trim()
    || (colorMode !== "BW" && colorMode !== "COLOR")
    || !Number.isSafeInteger(copies)
    || Number(copies) < 1
    || Number(copies) > 100
  ) {
    return apiError("VALIDATION_ERROR", "Проверьте заполненные поля", 400);
  }

  if (bindingType !== null && bindingType !== "GLUE" && bindingType !== "SPIRAL") {
    return fieldError("bindingType", "Выберите переплёт: без переплёта, клеевой или пружина");
  }

  if (dataSource === "mock") {
    const bindingPrice = bindingType ? bindingOptions[bindingType].price : 0;
    const pageCount = mockOrderStore.documents.get(documentId)?.pageCount ?? 12;
    const city = user.city.trim().toLocaleLowerCase("ru");
    const offers = printPointFixtures
      .filter((point) => point.city.trim().toLocaleLowerCase("ru") === city)
      .map((point) => {
        const pricePerPage = colorMode === "BW"
          ? point.pricePerPageBw
          : point.pricePerPageColor;
        const printSubtotal = pageCount * Number(copies) * pricePerPage;
        return {
          printPointId: point.id,
          name: point.name,
          city: point.city,
          address: point.address,
          workingHours: point.workingHours,
          pricePerPage,
          printSubtotal,
          total: printSubtotal + bindingPrice,
        };
      });
    const quote = {
      id: randomUUID(),
      expiresAt: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
      city: user.city,
      documentId,
      pageCount,
      colorMode,
      copies: Number(copies),
      bindingType,
      bindingPrice,
      offers,
    } satisfies components["schemas"]["Quote"];
    mockOrderStore.quotes.set(quote.id, { ownerId: user.id, quote });
    return NextResponse.json(quote, { status: 201 });
  }

  const token = request.cookies.get(SESSION_COOKIE)?.value;
  try {
    const backend = await fetch(`${apiBaseUrl}/quotes`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ documentId, colorMode, copies, ...(bindingType ? { bindingType } : {}) }),
    });
    return NextResponse.json(await backend.json(), { status: backend.status });
  } catch {
    return apiError("INTERNAL_ERROR", "Не удалось выполнить операцию", 500);
  }
}
