import type { ApiSchema } from "@/shared/api/contract";
import type { components } from "@/shared/api/schema-v2";

import type { UploadedDocument } from "@/shared/upload-policy";
import { clientFixture, orderFixtures } from "@/shared/api/contract-fixtures";
import type { OrderReview } from "@/shared/order-review";

type IdempotentResult = { bodyKey: string; orderId: string };
export type ClientOrder = ApiSchema<"OrderClient"> & Partial<Pick<components["schemas"]["OrderClient"], "bindingType" | "bindingPrice" | "revision">>;
type StoredOrder = { ownerId: string; order: ClientOrder };
type StoredQuote = { ownerId: string; quote: components["schemas"]["Quote"] };
type MockOrderStore = {
  documents: Map<string, UploadedDocument>;
  quotes: Map<string, StoredQuote>;
  orders: Map<string, StoredOrder>;
  reviews: Map<string, OrderReview>;
  idempotency: Map<string, IdempotentResult>;
};

const globalStore = globalThis as typeof globalThis & {
  __copyhouseMockOrderStore?: MockOrderStore;
};

// shortcut: Mock state is process-local; replace it when the mock flow needs
// persistence across multiple server instances.
const issuedFixture = orderFixtures.find((order) => order.status === "ISSUED")!;

export const mockOrderStore: MockOrderStore = globalStore.__copyhouseMockOrderStore ??= {
  documents: new Map(),
  quotes: new Map(),
  orders: new Map([[issuedFixture.id, { ownerId: clientFixture.id, order: issuedFixture }]]),
  reviews: new Map(),
  idempotency: new Map(),
};

// A dev server may still hold the store from before reviews were added.
mockOrderStore.reviews ??= new Map();

export function resetMockOrderStore() {
  mockOrderStore.documents.clear();
  mockOrderStore.quotes.clear();
  mockOrderStore.orders.clear();
  mockOrderStore.reviews.clear();
  mockOrderStore.idempotency.clear();
}
