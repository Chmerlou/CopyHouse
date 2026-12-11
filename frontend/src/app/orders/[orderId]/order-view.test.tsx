import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { orderFixtures } from "@/shared/api/contract-fixtures";
import { OrderView, type LoadOrder, type PayOrder } from "./order-view";

describe("OrderView", () => {
  it("refreshes the order on live updates and reconnects without repeating the toast", async () => {
    const printing = { ...orderFixtures[2], revision: 3 };
    const ready = { ...printing, status: "READY" as const, pickupCode: "048231", revision: 4 };
    const loadOrder = vi.fn<LoadOrder>().mockResolvedValueOnce(printing)
      .mockResolvedValueOnce(ready).mockResolvedValueOnce(ready).mockResolvedValueOnce(printing);
    const stream = new EventTarget();
    const close = vi.fn();
    const open = vi.fn(function () { return Object.assign(stream, { close }); });
    vi.stubGlobal("EventSource", open);

    try {
      const { unmount } = render(<OrderView orderId={printing.id} loadOrder={loadOrder} liveUpdates />);
      expect(await screen.findByRole("heading", { name: "Заказ печатают" })).toBeVisible();
      await waitFor(() => expect(open).toHaveBeenCalledWith(`/api/order-events?orderId=${printing.id}`));

      act(() => { stream.dispatchEvent(new MessageEvent("message")); });
      expect(await screen.findByRole("heading", { name: "Заказ готов к выдаче" })).toBeVisible();
      expect(screen.getByText("048231")).toBeVisible();
      expect(screen.queryByRole("region", { name: "Уведомление о готовности" })).not.toBeInTheDocument();
      expect(screen.queryByRole("status")).not.toBeInTheDocument();

      act(() => { stream.dispatchEvent(new MessageEvent("notification.ready", { data: "3" })); });
      expect(screen.queryByRole("region", { name: "Уведомление о готовности" })).not.toBeInTheDocument();
      act(() => { stream.dispatchEvent(new MessageEvent("notification.ready", { data: "4" })); });
      const notice = screen.getByRole("region", { name: "Уведомление о готовности" });
      expect(notice).toHaveTextContent(`Заказ готов. Заберите его по коду 048231 по адресу ${ready.printPoint.address}.`);
      expect(screen.getByRole("link", { name: "Посмотреть письмо" })).toHaveAttribute("href", `/api/orders/${ready.id}/ready-email`);
      const toast = screen.getByText("Заказ готов", { exact: true });
      expect(toast).toHaveAttribute("role", "status");

      act(() => { stream.dispatchEvent(new Event("disconnected")); });
      await act(async () => { stream.dispatchEvent(new MessageEvent("message")); });
      await waitFor(() => expect(loadOrder).toHaveBeenCalledTimes(3));
      act(() => { stream.dispatchEvent(new MessageEvent("notification.ready", { data: "4" })); });
      expect(screen.getByText("Заказ готов", { exact: true })).toBe(toast);
      expect(screen.getByRole("region", { name: "Уведомление о готовности" })).toBe(notice);

      await act(async () => { stream.dispatchEvent(new MessageEvent("message")); });
      expect(loadOrder).toHaveBeenCalledTimes(4);
      expect(screen.getByRole("heading", { name: "Заказ готов к выдаче" })).toBeVisible();
      unmount();
      expect(close).toHaveBeenCalledOnce();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("pays a created order with the internal test button", async () => {
    const user = userEvent.setup();
    const created = { ...orderFixtures[0], bindingType: null, bindingPrice: 0 };
    const paid = { ...created, status: "PAID" as const, payment: { status: "SUCCEEDED" as const, amount: created.total } };
    const payOrder = vi.fn<PayOrder>().mockResolvedValue(paid);
    render(<OrderView orderId={created.id} loadOrder={vi.fn<LoadOrder>().mockResolvedValue(created)} payOrder={payOrder} />);

    expect(await screen.findByText("Ожидает оплаты")).toBeInTheDocument();
    expect(screen.queryByText("Переплёт", { exact: true })).not.toBeInTheDocument();
    expect(screen.getByText("Заказ оформлен")).toBeInTheDocument();
    expect(screen.getByText("После оплаты мы передадим заказ в копицентр.")).toBeVisible();
    expect(screen.getByText("Тестовая оплата. Деньги не спишутся.")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Оплатить заказ" }));

    expect(await screen.findByRole("heading", { name: "Оплата прошла" })).toHaveFocus();
    expect(screen.getByText("Тестовая оплата прошла без списания денег.")).toBeVisible();
    expect(screen.getByText(/Код выдачи появится/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Мои заказы" })).toHaveAttribute("href", "/account/orders");
    expect(payOrder).toHaveBeenCalledWith(created.id, "SUCCESS");
  });

  it("keeps the test payment available after failure", async () => {
    const user = userEvent.setup();
    const created = orderFixtures[0];
    const failed = { ...created, payment: { status: "FAILED" as const, amount: created.total } };
    render(<OrderView orderId={created.id} loadOrder={vi.fn<LoadOrder>().mockResolvedValue(created)} payOrder={vi.fn<PayOrder>().mockResolvedValue(failed)} />);
    await screen.findByText("Ожидает оплаты");
    await user.click(screen.getByRole("button", { name: "Оплатить заказ" }));
    expect(await screen.findByText("Оплата не прошла")).toBeInTheDocument();
    expect(screen.getByText("Повторите оплату, чтобы передать заказ в печать.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Оплатить заказ" })).toBeEnabled();
  });

  it("keeps the current status after a failed refresh, then shows the pickup code when ready", async () => {
    const user = userEvent.setup();
    const printing = orderFixtures[2];
    const ready = { ...printing, printPoint: { ...printing.printPoint, workingHours: "Ежедневно 09:00–21:00" },
      status: "READY" as const, pickupCode: "048231" };
    const loadOrder = vi.fn<LoadOrder>()
      .mockResolvedValueOnce(printing)
      .mockRejectedValueOnce(new Error("network"))
      .mockResolvedValueOnce(ready);
    render(<OrderView orderId={printing.id} loadOrder={loadOrder} />);

    expect(await screen.findByRole("heading", { name: "Заказ печатают" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Оплатить заказ" })).not.toBeInTheDocument();
    expect(screen.queryByText("048231")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Обновить статус" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Не удалось обновить статус");
    expect(screen.getByRole("heading", { name: "Заказ печатают" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Обновить статус" }));
    expect(await screen.findByRole("heading", { name: "Заказ готов к выдаче" })).toBeVisible();
    const pickup = screen.getByRole("region", { name: "Получение заказа" });
    expect(pickup).toHaveTextContent("048231");
    expect(pickup).toHaveTextContent(ready.printPoint.address);
    expect(pickup).toHaveTextContent(ready.printPoint.workingHours);
  });

  it("keeps the pickup code in an issued order without showing payment or the ready notice", async () => {
    const issued = orderFixtures[4];
    render(<OrderView orderId={issued.id} loadOrder={vi.fn<LoadOrder>().mockResolvedValue(issued)} />);
    expect(await screen.findByRole("heading", { name: "Заказ выдан" })).toBeVisible();
    expect(screen.getByText(issued.pickupCode!)).toBeVisible();
    expect(screen.queryByRole("region", { name: "Уведомление о готовности" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Оплатить заказ" })).not.toBeInTheDocument();
  });

  it("allows rating an issued order and preserves the draft for retry", async () => {
    const user = userEvent.setup();
    const order = orderFixtures[4];
    const request = vi.spyOn(globalThis, "fetch")
      .mockRejectedValueOnce(new Error("network"))
      .mockResolvedValueOnce(new Response(null, { status: 201 }));
    try {
      render(<OrderView orderId={order.id} loadOrder={async () => order} reviewEnabled />);
      await user.click(await screen.findByRole("button", { name: "Оставить отзыв" }));
      await user.click(screen.getByRole("radio", { name: "4 из 5" }));
      await user.type(screen.getByRole("textbox", { name: "Текст отзыва (необязательно)" }), "Хорошая печать");
      await user.click(screen.getByRole("button", { name: "Опубликовать отзыв" }));
      expect(await screen.findByRole("alert")).toHaveTextContent("Попробуйте ещё раз.");
      expect(screen.getByRole("radio", { name: "4 из 5" })).toBeChecked();
      await user.click(screen.getByRole("button", { name: "Опубликовать отзыв" }));
      expect(await screen.findByText(/Отзыв опубликован/)).toBeVisible();
      expect(request).toHaveBeenLastCalledWith(`/api/orders/${order.id}/reviews`, expect.objectContaining({
        body: JSON.stringify({ rating: 4, text: "Хорошая печать" }),
      }));
    } finally {
      request.mockRestore();
    }
  });
});
