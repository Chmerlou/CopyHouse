import Link from "next/link";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { getMockPointReviews, getMockReviewPoint, mockPointRating } from "@/app/api/print-points/mock-reviews";
import type { components } from "@/shared/api/schema-v2";
import type { User } from "@/shared/auth/contracts";
import { apiBaseUrl, dataSource, getCurrentUser, SESSION_COOKIE } from "@/shared/auth/server";
import { reviewCountLabel } from "@/shared/order-review";
import { routes } from "@/shared/routes";
import { RatingStars } from "@/shared/ui/print-indicators";
import styles from "../../points.module.css";

type Props = {
  params: Promise<{ printPointId: string }>;
  searchParams: Promise<{ city?: string | string[]; page?: string | string[] }>;
};

const pageSize = 20;
const reviewDate = new Intl.DateTimeFormat("ru-RU", { dateStyle: "long", timeZone: "Europe/Moscow" });
type V2 = components["schemas"];

async function loadPointReviews(printPointId: string, user: User | null, city: string, requestedPage: number) {
  if (user?.role === "ADMIN") return null;
  if (dataSource === "mock") {
    const point = getMockReviewPoint(printPointId, user, city ? city.toLocaleLowerCase("ru") : undefined);
    if (!point) return null;
    const allReviews = getMockPointReviews(printPointId);
    const rating = mockPointRating(allReviews);
    const totalPages = Math.max(1, Math.ceil(rating.ratingCount / pageSize));
    const page = Math.min(requestedPage, totalPages);
    const start = (page - 1) * pageSize;
    return { point, ...rating, page, totalPages, reviews: allReviews.slice(start, start + pageSize) };
  }
  if (!city) return null;

  const token = user ? (await cookies()).get(SESSION_COOKIE)?.value : undefined;
  async function get<T>(path: string, query: URLSearchParams) {
    const response = await fetch(`${apiBaseUrl}${path}?${query}`, {
      headers: token ? { authorization: `Bearer ${token}` } : undefined,
      cache: "no-store",
    });
    if (!response.ok) throw new Error("point_request_failed");
    return response.json() as Promise<T>;
  }

  // The public catalog carries the rating. The endpoint for a single point requires ownership.
  const query = new URLSearchParams({ city, limit: "100" });
  for (let catalogPage = 1; ; catalogPage++) {
    query.set("page", String(catalogPage));
    const catalog = await get<V2["PrintPointPublicList"]>("/print-points", query);
    const point = catalog.items.find(({ id }) => id === printPointId);
    if (point && point.ratingCount !== undefined) {
      const { ratingCount, ratingAvgHundredths } = point;
      const totalPages = Math.max(1, Math.ceil(ratingCount / pageSize));
      const page = Math.min(requestedPage, totalPages);
      const reviewQuery = new URLSearchParams({ city, page: String(page), limit: String(pageSize) });
      const reviews = ratingCount > 0
        ? (await get<V2["ReviewList"]>(`/print-points/${encodeURIComponent(printPointId)}/reviews`, reviewQuery)).items
        : [];
      return { point, ratingCount, ratingAvgHundredths, page, totalPages, reviews };
    }
    if (point || catalogPage >= catalog.pagination.totalPages) return null;
  }
}

export default function PointReviewsPage(props: Props) {
  return (
    <Suspense fallback={<main className={styles.page} id="main-content"><p role="status">Загружаем отзывы…</p></main>}>
      <PointReviewsContent {...props} />
    </Suspense>
  );
}

async function PointReviewsContent({ params, searchParams }: Props) {
  await connection();
  const [user, { printPointId }, query] = await Promise.all([getCurrentUser(), params, searchParams]);
  const city = typeof query.city === "string" ? query.city.trim().slice(0, 100) : "";
  const requestedPage = typeof query.page === "string" && /^\d+$/.test(query.page) ? Number(query.page) : 1;
  const catalogHref = city ? `${routes.points}?${new URLSearchParams({ city })}` : routes.points;
  const result = await loadPointReviews(printPointId, user, (user?.city || city).trim(), Math.max(1, requestedPage))
    .catch(() => undefined);
  if (result === null) notFound();
  if (!result) return (
    <main className={styles.page} id="main-content" tabIndex={-1}>
      <div className={styles.reviewsPage}>
        <Link className={styles.backLink} href={catalogHref}>Назад к точкам печати</Link>
        <p className={styles.reviewsEmpty} role="alert">Не удалось загрузить отзывы. Обновите страницу, чтобы повторить.</p>
      </div>
    </main>
  );
  const { point, reviews, ratingCount, ratingAvgHundredths, page, totalPages } = result;

  return (
    <main id="main-content" tabIndex={-1} className={styles.page}>
      <div className={styles.reviewsPage}>
        <Link className={styles.backLink} href={catalogHref}>Назад к точкам печати</Link>
        <header className={styles.heading}>
          <h1>Отзывы о точке</h1>
          <p><strong>{point.name}</strong><br />{point.city}, {point.address}</p>
        </header>
        {ratingAvgHundredths !== undefined ? (
          <>
            <div className={styles.reviewsOverview}>
              <RatingStars rating={ratingAvgHundredths / 100} precision={2} />
              <span>{reviewCountLabel(ratingCount)}</span>
            </div>
            <ul className={styles.reviewsList} aria-label="Отзывы клиентов">
              {reviews.map((review, index) => (
                <li key={`${review.createdAt}-${index}`}>
                  <div className={styles.reviewMeta}>
                    <RatingStars rating={review.rating} />
                    <time dateTime={review.createdAt}>{reviewDate.format(new Date(review.createdAt))}</time>
                  </div>
                  {review.text && <p>{review.text}</p>}
                </li>
              ))}
            </ul>
            {totalPages > 1 && (
              <nav className={styles.reviewPagination} aria-label="Страницы отзывов">
                {page > 1 && <Link href={routes.pointReviews(printPointId, city, page - 1)}>Предыдущая</Link>}
                <span>Страница {page} из {totalPages}</span>
                {page < totalPages && <Link href={routes.pointReviews(printPointId, city, page + 1)}>Следующая</Link>}
              </nav>
            )}
          </>
        ) : (
          <p className={styles.reviewsEmpty}>Отзывов пока нет</p>
        )}
      </div>
    </main>
  );
}
