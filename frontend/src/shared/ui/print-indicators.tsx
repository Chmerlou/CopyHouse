import type { CSSProperties } from "react";
import type { ApiSchema } from "../api/contract";
import { orderStatusLabel } from "../order-status";
import styles from "./print-indicators.module.css";

type OrderStatus = ApiSchema<"OrderStatus">;

export function LiveStatusBadge({ status, label = orderStatusLabel(status), failed = false }: { status: OrderStatus; label?: string; failed?: boolean }) {
  return <span className={`${styles.indicator} ${styles.live}`} data-status={status} data-failed={failed}>{label}</span>;
}

export function RatingStars({ rating, precision = 1 }: { rating: number | null; precision?: number }) {
  if (rating === null) return <span>Пока нет оценок</span>;

  const normalizedRating = Math.min(5, Math.max(0, rating));
  const halfStarRating = Math.round(normalizedRating * 2) / 2;
  const score = normalizedRating.toLocaleString("ru-RU", {
    minimumFractionDigits: precision === 2 ? 2 : 0,
    maximumFractionDigits: precision,
  });
  return (
    <span className={styles.rating}>
      <span aria-hidden="true" className={styles.stars}>
        {Array.from({ length: 5 }, (_, index) => {
          const fill = Math.min(1, Math.max(0, halfStarRating - index)) * 100;
          return (
            <span className={styles.star} style={{ "--star-fill": `${fill}%` } as CSSProperties} key={index} />
          );
        })}
      </span>
      <span>{score} из 5</span>
    </span>
  );
}

const bindingNames = { GLUE: "Клеевой переплёт", SPIRAL: "Переплёт на пружине" };

export function BindingChip({ type }: { type: keyof typeof bindingNames }) {
  return <span className={`${styles.indicator} ${styles.binding}`}>{bindingNames[type]}</span>;
}
