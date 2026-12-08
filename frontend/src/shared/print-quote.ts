import type { ApiSchema } from "./api/contract";
import type { components } from "./api/schema-v2";
import { savePrintSettings, type PrintOptions } from "./order-draft";
import { bindingUnavailable } from "./print-binding";

type V2 = components["schemas"];
export type QuoteOffer = ApiSchema<"QuoteOffer"> & Partial<Pick<V2["QuoteOffer"], "printSubtotal">>;
export type Quote = Omit<ApiSchema<"Quote">, "offers"> & { offers: QuoteOffer[] }
  & Partial<Pick<V2["Quote"], "bindingType" | "bindingPrice">>;

export class PointRequestError extends Error {
  constructor(message: string, readonly signIn = false) {
    super(message);
  }
}

export async function requestQuote(input: PrintOptions, signal?: AbortSignal): Promise<Quote> {
  const response = await fetch("/api/quotes", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
    signal,
  });
  if (response.status === 401) throw new PointRequestError("Войдите в аккаунт снова, чтобы получить цены.", true);
  if (!response.ok) {
    const error = await response.json().catch(() => null) as { code?: string } | null;
    throw new PointRequestError(error?.code === "BINDING_UNAVAILABLE" ? bindingUnavailable : "Попробуйте рассчитать стоимость ещё раз.");
  }
  return response.json();
}

export function quoteMatchesOptions(quote: Quote, options: PrintOptions) {
  return quote.documentId === options.documentId && quote.colorMode === options.colorMode
    && quote.copies === options.copies && (quote.bindingType ?? null) === (options.bindingType ?? null);
}

export function saveQuotedPoint(quote: Quote, offer: QuoteOffer) {
  savePrintSettings({
    documentId: quote.documentId,
    colorMode: quote.colorMode,
    copies: quote.copies,
    quoteId: quote.id,
    printPointId: offer.printPointId,
    printPointName: offer.name,
    printPointAddress: offer.address,
    pricePerPage: offer.pricePerPage,
    bindingType: quote.bindingType,
    bindingPrice: quote.bindingPrice,
    printSubtotal: offer.printSubtotal,
    total: offer.total,
    expiresAt: quote.expiresAt,
  });
}
