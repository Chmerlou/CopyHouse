import type { ApiSchema } from "@/shared/api/contract";
import { pointRequest } from "../point-management/backend";
import type { OrderQueueView } from "./provider-links";

type OrderList = ApiSchema<"OrderPointList">;
const queueStatuses = {
  active: ["PAID", "PRINTING", "READY"],
  completed: ["ISSUED", "CANCELLED"],
} as const;

export async function loadOrderQueue(printPointId: string, view: OrderQueueView, page: number, limit: number) {
  const end = page * limit;
  const batchSize = Math.min(end, 100);
  const statuses = queueStatuses[view];
  const fetchPage = (status: ApiSchema<"OrderStatus">, sourcePage: number) => {
    const query = new URLSearchParams({ printPointId, status, page: String(sourcePage), limit: String(batchSize) });
    return pointRequest<OrderList>(`/point/orders?${query}`);
  };
  const first = await Promise.all(statuses.map((status) => fetchPage(status, 1)));
  const error = first.find((result) => !result.ok);
  if (error) return error;

  const lists = first.filter((result) => result.ok).map(({ data }) => data);
  const totalItems = lists.reduce((total, list) => total + list.pagination.totalItems, 0);
  const pagination = { page, limit, totalItems, totalPages: Math.ceil(totalItems / limit) };
  if (page > pagination.totalPages) return { ok: true, data: { items: [], pagination } } as const;

  const items = lists.flatMap((list) => list.items);
  const lastBatch = Math.ceil(end / batchSize);
  for (let sourcePage = 2; sourcePage <= lastBatch; sourcePage++) {
    const remaining = statuses.filter((_, index) => sourcePage <= lists[index].pagination.totalPages);
    if (remaining.length === 0) break;
    const results = await Promise.all(remaining.map((status) => fetchPage(status, sourcePage)));
    for (const result of results) {
      if (!result.ok) return result;
      items.push(...result.data.items);
    }
  }
  items.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt) || b.id.localeCompare(a.id));
  return { ok: true, data: { items: items.slice(end - limit, end), pagination } } as const;
}
