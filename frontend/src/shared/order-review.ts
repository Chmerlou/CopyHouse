import type { components } from "./api/schema-v2";

export type OrderReview = components["schemas"]["Review"];
export type ReviewRequest = components["schemas"]["ReviewRequest"];

export const ratingPrompt = "Оцените точку от 1 до 5";
export const reviewTooLong = "Текст отзыва не длиннее 1000 символов";
export const reviewTooEarly = "Отзыв можно оставить только после выдачи заказа";
export const reviewAlreadyExists = "Отзыв по этому заказу уже оставлен";
export const reviewTextLimit = 1000;
