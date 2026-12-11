export const routes = {
  home: "/",
  login: "/login",
  register: "/register",
  points: "/points",
  pointReviews: (pointId: string, city?: string, page = 1) => {
    const query = new URLSearchParams();
    if (city) query.set("city", city);
    if (page > 1) query.set("page", String(page));
    const search = query.toString();
    return `/points/${encodeURIComponent(pointId)}/reviews${search ? `?${search}` : ""}`;
  },
  orderPoints: (documentId: string) => `/points?${new URLSearchParams({ documentId })}`,
  upload: "/upload",
  accountOrders: "/account/orders",
  settings: "/account/settings",
  provider: "/provider",
  adminPoints: "/admin/print-points",
  configure: (documentId: string) => `/configure/${documentId}`,
  checkout: (documentId: string) => `/checkout/${documentId}`,
  order: (orderId: string) => `/orders/${orderId}`,
} as const;

export function safeReturnTo(value: string | null, fallback = routes.upload) {
  return value?.startsWith("/") && !value.startsWith("//") ? value : fallback;
}
