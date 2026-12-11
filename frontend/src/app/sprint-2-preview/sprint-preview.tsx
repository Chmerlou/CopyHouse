"use client";

import { useRef } from "react";
import { BindingChip, LiveStatusBadge, RatingStars } from "@/shared/ui/print-indicators";
import styles from "../order-flow.module.css";
import { OrderTimeline } from "../orders/order-timeline";
import previewStyles from "./sprint-preview.module.css";
import { useMockOrderFeed } from "./use-mock-order-feed";

const money = new Intl.NumberFormat("ru-RU", { style: "currency", currency: "RUB" });

export function SprintPreview() {
  const { order, orders, connected, send } = useMockOrderFeed();
  const status = order?.status;
  const paymentFailed = status === "CREATED" && order?.paymentStatus === "FAILED";
  const pickupCode = status === "READY" || status === "ISSUED" ? order?.pickupCode : undefined;
  const queue = [...orders.values()].sort((first, second) => second.updatedAt.localeCompare(first.updatedAt));
  const dialog = useRef<HTMLDialogElement>(null);

  return (
    <main id="main-content" className={styles.page}>
      <section className={`${styles.shell} ${styles.card} ${previewStyles.panel}`}>
        <h1>Статусы заказа</h1>
        <p role="status" className={previewStyles.connection} data-connected={connected}>
          {connected ? "Подписки на заказ и ленту активны" : order
            ? "Связь прервана. Переподключаемся…" : "Подключаемся к мок-серверу…"}
        </p>
        <section aria-labelledby="demo-order-heading">
          <h2 className={previewStyles.sectionTitle} id="demo-order-heading">Заказ клиента</h2>
          <p aria-live="polite" className={previewStyles.currentStatus}>
            {status ? (
              <LiveStatusBadge key={`${status}:${paymentFailed}`} status={status} label={paymentFailed ? "Оплата не прошла" : undefined} failed={paymentFailed} />
            ) : "Ожидаем заказ"}
          </p>
          {status !== "CANCELLED" && <OrderTimeline status={status === "CREATED" ? undefined : status} />}
          {order && (
            <dl className={styles.summary}>
              <div><dt>Точка печати</dt><dd>{order.printPoint.name}<span>{order.printPoint.address}</span></dd></div>
              {pickupCode && <div><dt>Код выдачи</dt><dd>{pickupCode}</dd></div>}
              {order.bindingType && (
                <div><dt>Переплёт</dt><dd><BindingChip type={order.bindingType} /><span>{money.format(order.bindingPrice / 100)}</span></dd></div>
              )}
              <div className={styles.total}><dt>Итого</dt><dd>{money.format(order.total / 100)}</dd></div>
            </dl>
          )}
        </section>
        <section className={previewStyles.queue} aria-labelledby="demo-queue-heading">
          <h2 className={previewStyles.sectionTitle} id="demo-queue-heading">Входящие заказы точки</h2>
          <div aria-live="polite">
            {queue.length > 0 ? (
              <ul>
                {queue.map(({ orderId, printPoint, status, total }) => (
                  <li key={orderId}>
                    <span className={previewStyles.queueOrder}><strong>№ {orderId.slice(0, 8)}</strong><span>{printPoint.name}</span></span>
                    <span className={previewStyles.queuePrice}>{money.format(total / 100)}</span>
                    <LiveStatusBadge status={status} />
                  </li>
                ))}
              </ul>
            ) : <p className={previewStyles.empty}>Новых заказов нет</p>}
          </div>
        </section>
        <dl className={styles.summary}>
          <div>
            <dt>Рейтинг точки</dt>
            <dd><RatingStars rating={4.6} /></dd>
          </div>
        </dl>
        <section className={previewStyles.scenario} aria-labelledby="demo-scenario-heading">
          <h2 className={previewStyles.sectionTitle} id="demo-scenario-heading">Управление демо</h2>
          <button className={styles.primary} type="button" disabled={!connected || !status || status === "ISSUED"} onClick={() => send("next")}>Следующий статус</button>
          <div className={previewStyles.actions}>
            <button className={styles.secondary} type="button" disabled={!connected || status !== "CREATED" || paymentFailed} onClick={() => send("payment-failure")}>Ошибка оплаты</button>
            <button className={styles.secondary} type="button" disabled={!connected || queue.some((item) => item.orderId !== order?.orderId)} onClick={() => send("new-order")}>Добавить входящий заказ</button>
            <button className={styles.secondary} type="button" disabled={!connected} onClick={() => send("disconnect")}>Разорвать связь</button>
            <button className={styles.secondary} type="button" disabled={!connected} onClick={() => send("reset")}>Сбросить сценарий</button>
            <button className={styles.secondary} type="button" disabled={status !== "ISSUED"} onClick={() => dialog.current?.showModal()}>Открыть мок отзыва</button>
          </div>
        </section>

        <dialog ref={dialog} className={`${styles.card} ${previewStyles.dialog}`} aria-labelledby="review-preview-title">
          <h2 id="review-preview-title">Отзыв о точке</h2>
          <p>Оцените точку от 1 до 5. Текст можно не писать.</p>
          <RatingStars rating={5} />
          <form method="dialog">
            <button type="submit" className={styles.secondary}>Закрыть</button>
          </form>
        </dialog>
      </section>
    </main>
  );
}
