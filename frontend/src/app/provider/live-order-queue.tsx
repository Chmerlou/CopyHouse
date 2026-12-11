"use client";

import { useRouter } from "next/navigation";
import { useOrderEvents } from "@/shared/api/use-order-events";

export function LiveOrderQueue() {
  const router = useRouter();
  useOrderEvents("/api/order-events", () => router.refresh());
  return null;
}
