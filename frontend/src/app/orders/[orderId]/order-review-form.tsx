"use client";

import { type FormEvent, useEffect, useRef, useState } from "react";
import { ratingPrompt, reviewAlreadyExists, reviewTextLimit, reviewTooEarly, reviewTooLong, type ReviewRequest } from "@/shared/order-review";
import styles from "../../order-flow.module.css";

const ratings = [1, 2, 3, 4, 5];
const retryMessage = "Не удалось опубликовать отзыв. Попробуйте ещё раз.";

export function OrderReviewForm({ orderId, alreadyReviewed }: { orderId: string; alreadyReviewed: boolean }) {
  const [open, setOpen] = useState(false);
  const [rating, setRating] = useState(0);
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [result, setResult] = useState(alreadyReviewed ? reviewAlreadyExists : "");
  const [sending, setSending] = useState(false);
  const pending = useRef(false);
  const firstStar = useRef<HTMLInputElement>(null);
  const textInput = useRef<HTMLTextAreaElement>(null);
  const submitButton = useRef<HTMLButtonElement>(null);
  const notice = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (open) firstStar.current?.focus();
  }, [open]);

  useEffect(() => {
    if (result && open) notice.current?.focus();
  }, [result, open]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current) return;
    if (!rating) {
      setError(ratingPrompt);
      firstStar.current?.focus();
      return;
    }
    const trimmed = text.trim();
    if ([...trimmed].length > reviewTextLimit) {
      setError(reviewTooLong);
      textInput.current?.focus();
      return;
    }

    pending.current = true;
    setSending(true);
    setError("");
    try {
      const input: ReviewRequest = trimmed ? { rating, text: trimmed } : { rating };
      const response = await fetch(`/api/orders/${encodeURIComponent(orderId)}/reviews`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(input),
      });
      if (response.ok) {
        setResult("Отзыв опубликован. Он виден на карточке точки.");
        return;
      }
      const body = await response.json().catch(() => null) as { code?: string } | null;
      if (body?.code === "REVIEW_ALREADY_EXISTS") {
        setResult(reviewAlreadyExists);
        return;
      }
      setError(body?.code === "REVIEW_TOO_EARLY" ? reviewTooEarly : response.status === 401
        ? "Войдите снова, чтобы оставить отзыв." : retryMessage);
    } catch {
      setError(retryMessage);
    } finally {
      pending.current = false;
      setSending(false);
      if (document.activeElement === document.body) submitButton.current?.focus();
    }
  }

  if (result) return <p className={styles.reviewNotice} ref={notice} tabIndex={-1} role="status">{result}</p>;
  if (!open) return <button className={styles.secondary} type="button" onClick={() => setOpen(true)}>Оставить отзыв</button>;

  return (
    <form className={styles.reviewForm} onSubmit={submit} aria-labelledby="review-title">
      <h2 id="review-title">Отзыв о точке</h2>
      <fieldset disabled={sending}>
        <legend>Оценка точки</legend>
        <div className={styles.reviewStars} data-invalid={error === ratingPrompt}>
          {ratings.map((value) => (
            <label key={value} data-filled={value <= rating}>
              <input ref={value === 1 ? firstStar : undefined} type="radio" name="review-rating" value={value}
                aria-label={`${value} из 5`}
                aria-describedby={error === ratingPrompt ? "review-rating-error" : undefined}
                checked={rating === value} onChange={() => { setRating(value); if (error === ratingPrompt) setError(""); }} />
              <span aria-hidden="true">{value <= rating ? "★" : "☆"}</span>
            </label>
          ))}
        </div>
        {error === ratingPrompt && <p id="review-rating-error" role="alert" className={styles.error}>{error}</p>}
        <label htmlFor="review-text">Текст отзыва (необязательно)</label>
        <textarea id="review-text" ref={textInput} rows={4} value={text}
          aria-invalid={error === reviewTooLong} aria-describedby={error === reviewTooLong ? "review-text-error" : undefined}
          onChange={(event) => {
          setText(event.target.value);
          if (error === reviewTooLong) setError("");
        }} />
        {error === reviewTooLong && <p id="review-text-error" role="alert" className={styles.error}>{error}</p>}
      </fieldset>
      {error && error !== ratingPrompt && error !== reviewTooLong && <p role="alert" className={styles.error}>{error}</p>}
      <button ref={submitButton} className={styles.primary} type="submit" aria-disabled={sending}>
        {sending ? "Публикуем…" : "Опубликовать отзыв"}
      </button>
    </form>
  );
}
