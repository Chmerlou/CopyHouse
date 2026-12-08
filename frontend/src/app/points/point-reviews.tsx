"use client";

import { useState } from "react";
import type { components } from "@/shared/api/schema-v2";
import { RatingStars } from "@/shared/ui/print-indicators";
import styles from "./points.module.css";

type ReviewList = components["schemas"]["ReviewList"];

export function PointReviews({ pointId, city }: { pointId: string; city: string }) {
  const [result, setResult] = useState<ReviewList>();
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  async function load(page = 1) {
    if (loading) return;
    setLoading(true);
    setFailed(false);
    try {
      const query = new URLSearchParams({ city, page: String(page) });
      const response = await fetch(`/api/print-points/${encodeURIComponent(pointId)}/reviews?${query}`, { cache: "no-store" });
      if (!response.ok) throw new Error("review_list_failed");
      setResult(await response.json() as ReviewList);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }

  return (
    <details className={styles.pointReviews} onToggle={(event) => {
      if (event.currentTarget.open) void load();
    }}>
      <summary>Отзывы о точке</summary>
      {loading ? <p role="status">Загружаем отзывы…</p> : failed ? (
        <p role="alert">Не удалось загрузить отзывы. <button type="button" onClick={() => void load()}>Повторить</button></p>
      ) : result?.items.length ? (
        <>
          <ul>
            {result.items.map((review, index) => (
              <li key={`${review.createdAt}:${index}`}>
                <RatingStars rating={review.rating} />
                {review.text && <p>{review.text}</p>}
              </li>
            ))}
          </ul>
          {result.pagination.page > 1 && <button type="button" onClick={() => void load(result.pagination.page - 1)}>Назад</button>}
          {result.pagination.page < result.pagination.totalPages && <button type="button" onClick={() => void load(result.pagination.page + 1)}>Дальше</button>}
        </>
      ) : result ? <p>Отзывов пока нет</p> : null}
    </details>
  );
}
