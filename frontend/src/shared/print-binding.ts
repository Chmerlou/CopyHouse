import type { components } from "./api/schema-v2";

type Schemas = components["schemas"];
export type BindingType = Schemas["BindingType"];

export const bindingOptions = {
  GLUE: { label: "Клеевой", price: 15000 },
  SPIRAL: { label: "Пружина", price: 20000 },
} satisfies Record<NonNullable<BindingType>, { label: string; price: number }>;

export const bindingUnavailable = "Этот переплёт больше не доступен";
