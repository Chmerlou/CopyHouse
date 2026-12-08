import type { ApiSchema } from "../api/contract";
import { orderStatusLabel } from "../order-status";
import styles from "./print-indicators.module.css";

type OrderStatus = ApiSchema<"OrderStatus">;

export function LiveStatusBadge({ status, label = orderStatusLabel(status) }: { status: OrderStatus; label?: string }) {
  return <span className={`${styles.indicator} ${styles.live}`} data-status={status}>{label}</span>;
}

export function RatingStars({ rating }: { rating: number | null }) {
  if (rating === null) return <span>Пока нет оценок</span>;

  const normalizedRating = Math.min(5, Math.max(0, rating));
  const score = rating.toLocaleString("ru-RU", { maximumFractionDigits: 1 });
  return (
    <span className={styles.rating}>
      <span aria-hidden="true" className={styles.stars}>
        {Array.from({ length: 5 }, (_, index) => {
          const fill = Math.min(1, Math.max(0, normalizedRating - index)) * 100;
          return (
            <span className={styles.star} key={index}>
              <span className={styles.emptyStar}>☆</span>
              <span className={styles.filledStar} style={{ width: `${fill}%` }}>★</span>
            </span>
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
