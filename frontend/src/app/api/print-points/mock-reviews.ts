import type { User } from "@/shared/auth/contracts";
import { printPointFixtures, printProviderFixture, providerPointFixtures } from "@/shared/api/contract-fixtures";
import { mockOrderStore } from "../orders/mock-store";

const demoReviews = [
  { printPointId: printPointFixtures[0].id, rating: 5, text: "Распечатали конспект и сделали переплёт. Страницы ровные, обложка держится хорошо.", createdAt: "2026-12-05T12:15:00Z" },
  { printPointId: printPointFixtures[0].id, rating: 4, text: "Цвета на распечатке понравились, вечером пришлось немного подождать.", createdAt: "2026-12-04T16:30:00Z" },
  { printPointId: printPointFixtures[0].id, rating: 5, text: "Заказ уже был готов, когда я пришла.", createdAt: "2026-12-02T10:00:00Z" },
  { printPointId: printPointFixtures[1].id, rating: 5, text: "Удобно забрать распечатки по пути домой.", createdAt: "2026-12-05T14:00:00Z" },
];

export function getMockReviewPoint(printPointId: string, user: User | null, city?: string) {
  if (user?.role === "ADMIN") return undefined;
  const point = printPointFixtures.find(({ id }) => id === printPointId);
  const ownsPoint = user?.id === printProviderFixture.id && providerPointFixtures.some(({ id }) => id === printPointId);
  return point && (ownsPoint || city === undefined || point.city.toLocaleLowerCase("ru") === city) ? point : undefined;
}

export function getMockPointReviews(printPointId: string) {
  const published = [...mockOrderStore.reviews.values()]
    .filter((review) => review.printPointId === printPointId);
  const demo = demoReviews.flatMap((review, index) => review.printPointId === printPointId
    ? [{ ...review, id: `demo-${index}` }]
    : []);
  return [...published, ...demo]
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt) || b.id.localeCompare(a.id));
}

export function mockPointRating(reviews: ReadonlyArray<{ rating: number }>) {
  const ratingCount = reviews.length;
  if (ratingCount === 0) return { ratingCount };
  const sum = reviews.reduce((total, review) => total + review.rating, 0);
  return { ratingCount, ratingAvgHundredths: Math.round(sum * 100 / ratingCount) };
}
