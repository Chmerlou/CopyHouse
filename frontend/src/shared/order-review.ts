import type { components } from "./api/schema-v2";

export type OrderReview = components["schemas"]["Review"];
export type ReviewRequest = components["schemas"]["ReviewRequest"];

export const ratingPrompt = "Оцените точку от 1 до 5";
export const reviewTooLong = "Текст отзыва не длиннее 1000 символов";
export const reviewTooEarly = "Отзыв можно оставить только после выдачи заказа";
export const reviewAlreadyExists = "Отзыв по этому заказу уже оставлен";
export const reviewTextLimit = 1000;

const reviewPlural = new Intl.PluralRules("ru-RU");
const reviewNumber = new Intl.NumberFormat("ru-RU");

export function reviewCountLabel(count: number) {
  const form = reviewPlural.select(count);
  const noun = form === "one" ? "отзыв" : form === "few" ? "отзыва" : "отзывов";
  return `${reviewNumber.format(count)} ${noun}`;
}
