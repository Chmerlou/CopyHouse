"use client";

import Link from "next/link";
import { type MouseEvent, useCallback, useEffect, useRef, useState } from "react";
import type { ApiSchema } from "@/shared/api/contract";
import { useOrderEvents } from "@/shared/api/use-order-events";
import type { BindingType } from "@/shared/print-binding";
import { bindingOptions } from "@/shared/print-binding";
import { routes } from "@/shared/routes";
import { OrderTimeline } from "../order-timeline";
import { requestPayment, type PayOrder } from "../payment-client";
import { OrderReviewForm } from "./order-review-form";
import styles from "../../order-flow.module.css";

type Order = ApiSchema<"OrderClient"> & { bindingType?: BindingType; bindingPrice?: number; revision?: number };
export type LoadOrder = (orderId: string) => Promise<Order>;
export type { PayOrder } from "../payment-client";
const money = new Intl.NumberFormat("ru-RU", { style: "currency", currency: "RUB", minimumFractionDigits: 2 });
const titles: Record<Order["status"], string> = {
  CREATED: "Заказ оформлен",
  PAID: "Оплата прошла",
  PRINTING: "Заказ печатают",
  READY: "Заказ готов к выдаче",
  ISSUED: "Заказ выдан",
  CANCELLED: "Заказ отменён",
};
const nextStep: Record<Order["status"], string> = {
  CREATED: "После оплаты мы передадим заказ в копицентр.",
  PAID: "Заказ передан в копицентр. Код выдачи появится здесь, когда распечатки будут готовы.",
  PRINTING: "Копицентр печатает ваш файл. Код выдачи появится здесь, когда распечатки будут готовы.",
  READY: "Заберите заказ по указанному адресу и покажите сотруднику код выдачи.",
  ISSUED: "Спасибо за заказ!",
  CANCELLED: "При необходимости оформите новый заказ в разделе «Мои заказы».",
};

async function requestOrder(orderId: string): Promise<Order> {
  const response = await fetch(`/api/orders/${encodeURIComponent(orderId)}`, { cache: "no-store" });
  if (response.status === 401) throw new Error("session_expired");
  if (response.status === 403 || response.status === 404) throw new Error("order_unavailable");
  if (!response.ok) throw new Error("load_order_failed");
  return response.json() as Promise<Order>;
}
export function OrderView({ orderId, loadOrder = requestOrder, payOrder = requestPayment, paymentRetry = false, reviewEnabled = false, alreadyReviewed = false, liveUpdates = false }: {
  orderId: string;
  loadOrder?: LoadOrder;
  payOrder?: PayOrder;
  paymentRetry?: boolean;
  reviewEnabled?: boolean;
  alreadyReviewed?: boolean;
  liveUpdates?: boolean;
}) {
  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);
  const [paying, setPaying] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [payError, setPayError] = useState(paymentRetry);
  const [refreshing, setRefreshing] = useState(false);
  const [requestVersion, setRequestVersion] = useState(0);
  const [statusToast, setStatusToast] = useState<{ text: string; readyRevision?: number } | null>(null);
  const [readyRevision, setReadyRevision] = useState<number | null>(null);
  const lastReadyRevision = useRef(0);
  const lastOrder = useRef<Order | null>(null);
  const status = order?.status;
  const canRefresh = status === "PAID" || status === "PRINTING" || status === "READY";
  const streamUrl = liveUpdates && (canRefresh || status === "CREATED")
    ? `/api/order-events?${new URLSearchParams({ orderId })}` : null;
  const connected = useOrderEvents(streamUrl, () => setRequestVersion((value) => value + 1), (revision) => {
    if (revision <= lastReadyRevision.current || revision < (lastOrder.current?.revision ?? 0)) return;
    lastReadyRevision.current = revision;
    setReadyRevision(revision);
    setStatusToast({ text: "Заказ готов", readyRevision: revision });
  });
  const actionButton = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const restoreFocus = useRef<{ status: Order["status"] | undefined } | null>(null);

  const showOrder = useCallback((value: Order) => {
    const previous = lastOrder.current;
    if ((value.revision ?? 0) < (previous?.revision ?? 0)) return;
    if (liveUpdates && previous && previous.status !== value.status && value.status !== "READY" && Object.hasOwn(titles, value.status)) {
      setStatusToast({ text: `Статус обновлён. ${titles[value.status]}` });
    }
    lastOrder.current = value;
    setOrder(value);
  }, [liveUpdates]);

  useEffect(() => {
    if (!statusToast) return;
    const timer = window.setTimeout(() => setStatusToast(null), 5000);
    return () => window.clearTimeout(timer);
  }, [statusToast]);

  useEffect(() => {
    if (!restoreFocus.current || paying || refreshing) return;
    const target = restoreFocus.current.status === status ? actionButton.current : heading.current;
    restoreFocus.current = null;
    if (document.activeElement === document.body) (target ?? heading.current)?.focus();
  }, [paying, refreshing, status]);

  useEffect(() => {
    let active = true;
    loadOrder(orderId).then((value) => {
      if (!active) return;
      showOrder(value);
      setLoadError(null);
    }).catch((reason: unknown) => {
      if (!active) return;
      const error = reason instanceof Error ? reason.message : "load_order_failed";
      setLoadError(error);
      if (error === "session_expired" || error === "order_unavailable") {
        lastOrder.current = null;
        setOrder(null);
        setReadyRevision(null);
        setStatusToast(null);
      }
    }).finally(() => {
      if (!active) return;
      setLoading(false);
      setRefreshing(false);
    });
    return () => { active = false; };
  }, [loadOrder, orderId, requestVersion, showOrder]);

  useEffect(() => {
    if (!canRefresh || connected) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") setRequestVersion((value) => value + 1);
    }, 15_000);
    return () => window.clearInterval(timer);
  }, [canRefresh, connected]);

  function refresh(event: MouseEvent<HTMLButtonElement>) {
    restoreFocus.current = document.activeElement === event.currentTarget ? { status } : null;
    setRefreshing(true);
    setRequestVersion((value) => value + 1);
  }

  async function pay(event: MouseEvent<HTMLButtonElement>) {
    if (paying) return;
    restoreFocus.current = document.activeElement === event.currentTarget ? { status } : null;
    setPaying(true);
    setPayError(false);
    try { showOrder(await payOrder(orderId, "SUCCESS")); } catch { setPayError(true); }
    finally { setPaying(false); }
  }

  if (loading) return <section className={styles.card} aria-busy="true"><p>Загружаем заказ…</p></section>;
  if (!order) return (
    <section className={styles.card}>
      <h1 ref={heading} tabIndex={-1}>Заказ недоступен</h1>
      <p className={styles.lead} role="alert">
        {loadError === "session_expired" ? "Войдите снова, чтобы открыть заказ."
          : loadError === "order_unavailable" ? "Проверьте, есть ли этот заказ в вашем списке."
            : "Не удалось загрузить заказ. Повторите попытку."}
      </p>
      {loadError === "session_expired" ? (
        <Link className={styles.secondary} href={`${routes.login}?returnTo=${encodeURIComponent(routes.order(orderId))}`}>Войти</Link>
      ) : loadError !== "order_unavailable" ? (
        <button ref={actionButton} className={styles.secondary} type="button" disabled={refreshing} onClick={refresh}>
          {refreshing ? "Загружаем…" : "Повторить"}
        </button>
      ) : null}
      <Link className={styles.back} href={routes.accountOrders}>Мои заказы</Link>
    </section>
  );
  const needsPayment = order.status === "CREATED";
  const readyForPickup = order.status === "READY";
  const showReadyNotice = readyForPickup && order.pickupCode && order.revision === readyRevision;
  const failed = needsPayment && order.payment?.status === "FAILED";
  const knownStatus = Object.hasOwn(titles, order.status);
  const description = failed ? "Повторите оплату, чтобы передать заказ в печать."
    : readyForPickup && !order.pickupCode ? "Код выдачи пока недоступен. Обновите статус, чтобы проверить его снова."
      : order.status === "CANCELLED" && order.payment?.status === "REFUNDED" ? "Тестовая оплата отменена. Деньги не списывались."
        : knownStatus ? nextStep[order.status] : "Обновите страницу позже, чтобы проверить заказ.";
  return (
    <section className={styles.card} aria-labelledby="order-title">
      <div aria-live={liveUpdates ? undefined : "polite"}>
        <h1 ref={heading} tabIndex={-1} id="order-title">{failed ? "Оплата не прошла" : knownStatus ? titles[order.status] : "Статус уточняется"}</h1>
        {readyForPickup && (
          <section className={styles.pickup} aria-label="Получение заказа">
            {showReadyNotice ? (
              <section className={styles.pickupNotice} aria-label="Уведомление о готовности">
                <p><strong>Заказ готов.</strong> Заберите его по коду <strong>{order.pickupCode}</strong> по адресу {order.printPoint.address}.</p>
                <a className={styles.back} href={`/api/orders/${encodeURIComponent(order.id)}/ready-email`} target="_blank" rel="noopener">Посмотреть письмо</a>
              </section>
            ) : order.pickupCode && <div className={styles.pickupCode}><span>Код выдачи</span><strong>{order.pickupCode}</strong></div>}
            <div className={styles.pickupPlace}>
              <strong>{order.printPoint.name}</strong>
              {!showReadyNotice && <span>{order.printPoint.city}, {order.printPoint.address}</span>}
              {order.printPoint.workingHours && <span>Часы работы: {order.printPoint.workingHours}</span>}
            </div>
          </section>
        )}
        {!showReadyNotice && <p className={styles.lead}>{description}</p>}
        <OrderTimeline status={order.status} />
      </div>
      {statusToast && (statusToast.readyRevision === undefined ? !readyForPickup : showReadyNotice) && (
        <p className={styles.statusToast} role="status">{statusToast.text}</p>
      )}
      <dl className={styles.summary}>
        {!readyForPickup && <div><dt>Точка печати</dt><dd><strong>{order.printPoint.name}</strong><span>{order.printPoint.city}, {order.printPoint.address}</span></dd></div>}
        {order.status === "ISSUED" && order.pickupCode && <div><dt>Код выдачи</dt><dd>{order.pickupCode}</dd></div>}
        <div><dt>Файл</dt><dd>{order.document.originalName}</dd></div>
        <div><dt>Печать</dt><dd>{order.colorMode === "BW" ? "Чёрно-белая" : "Цветная"}, {order.copies} экз.
          {order.bindingPrice !== undefined && <span>{money.format(order.subtotal / 100)}</span>}</dd></div>
        {order.bindingType && order.bindingPrice !== undefined && <div><dt>Переплёт</dt><dd>
          {bindingOptions[order.bindingType].label}
          <span>{money.format(order.bindingPrice / 100)}</span>
        </dd></div>}
        <div className={styles.total}><dt>Итого</dt><dd>{money.format(order.total / 100)}</dd></div>
      </dl>
      {needsPayment ? <p className={styles.paymentNote}>Тестовая оплата. Деньги не спишутся.</p>
        : order.status === "PAID" ? <p className={styles.paymentNote}>Тестовая оплата прошла без списания денег.</p> : null}
      {needsPayment && payError ? <p className={styles.error} role="alert">Не удалось подтвердить оплату. Заказ сохранён, оплату можно повторить.</p> : null}
      {loadError ? <p className={styles.error} role="alert">Не удалось обновить статус. Показаны последние данные.</p> : null}
      {needsPayment ? <button ref={actionButton} className={styles.primary} type="button" disabled={paying} onClick={pay}>
        {paying ? "Подтверждаем оплату…" : payError ? "Повторить оплату" : "Оплатить заказ"}
      </button> : null}
      {reviewEnabled && order.status === "ISSUED" && <OrderReviewForm orderId={orderId} alreadyReviewed={alreadyReviewed} />}
      <div className={styles.orderActions}>
        <Link className={styles.back} href={routes.accountOrders}>Мои заказы</Link>
        {canRefresh ? (
          <button ref={actionButton} className={styles.refresh} type="button" disabled={refreshing} onClick={refresh}>
            {refreshing ? "Обновляем…" : "Обновить статус"}
          </button>
        ) : null}
      </div>
    </section>
  );
}
