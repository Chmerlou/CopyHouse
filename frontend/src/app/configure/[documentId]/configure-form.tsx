"use client";

import { uploadFormat } from "@/shared/upload-policy";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { ApiSchema } from "@/shared/api/contract";
import { bindingOptions, type BindingType } from "@/shared/print-binding";
import {
  type PendingDocument,
  readPendingDocuments,
  readPrintOptions,
  readSelectedPrintPointId,
  savePendingDocuments,
  savePrintOptions,
} from "@/shared/order-draft";
import { PointRequestError, quoteMatchesOptions, requestQuote, saveQuotedPoint, type Quote, type QuoteOffer } from "@/shared/print-quote";
import { routes } from "@/shared/routes";
import { Button } from "@/shared/ui/ui";
import { PixelSprite } from "../../pixel-sprite";
import styles from "./configure.module.css";

type Document = PendingDocument;
type ColorMode = ApiSchema<"ColorMode">;

export type LoadDocument = (documentId: string) => Promise<Document>;

const subscribeToHydration = () => () => {};
const money = new Intl.NumberFormat("ru-RU", { style: "currency", currency: "RUB" });
const rubles = new Intl.NumberFormat("ru-RU", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const bindingChoices = [null, "GLUE", "SPIRAL"] as const;

function formatPreviewPrice(amount: number, estimated: boolean) {
  return estimated ? `от ${rubles.format(amount / 100)} руб.` : money.format(amount / 100);
}

function quoteIsCurrent(quote: Quote) {
  return Date.parse(quote.expiresAt) > Date.now();
}

async function requestDocument(documentId: string): Promise<Document> {
  const response = await fetch(`/api/documents/${encodeURIComponent(documentId)}`, {
    cache: "no-store",
  });
  if (!response.ok) throw new Error("document_failed");
  return response.json() as Promise<Document>;
}

export function ConfigureForm({
  documentId,
  loadDocument = requestDocument,
  bindingEnabled = false,
  showMockBindingPrices = false,
}: {
  documentId: string;
  loadDocument?: LoadDocument;
  bindingEnabled?: boolean;
  showMockBindingPrices?: boolean;
}) {
  const router = useRouter();
  const hydrated = useSyncExternalStore(subscribeToHydration, () => true, () => false);
  const [document, setDocument] = useState<Document | null>(null);
  const [documentError, setDocumentError] = useState(false);
  const [selectedColorMode, setSelectedColorMode] = useState<ColorMode | null>(null);
  const [selectedCopies, setSelectedCopies] = useState<string | null>(null);
  const [selectedBinding, setSelectedBinding] = useState<BindingType | undefined>(undefined);
  const [preview, setPreview] = useState<{ key: string; quote: Quote } | { key: string; error: PointRequestError }>();
  const [previewRetry, setPreviewRetry] = useState(0);
  const [quoting, setQuoting] = useState(false);
  const [quoteError, setQuoteError] = useState<PointRequestError | null>(null);
  const quoteRequest = useRef<AbortController | null>(null);
  const storedDocument = hydrated
    ? readPendingDocuments().find((item) => item.id === documentId) ?? null
    : null;
  const storedSettings = hydrated ? readPrintOptions(documentId) : null;
  const visibleDocument = document ?? storedDocument;
  const sourceFormat = visibleDocument?.sourceFormat ?? (visibleDocument ? uploadFormat({ name: visibleDocument.originalName, type: "" }) ?? "PDF" : null);
  const preferredPointId = storedDocument?.catalogPrintPointId ? readSelectedPrintPointId(documentId) : null;
  const colorMode = selectedColorMode ?? storedSettings?.colorMode ?? "BW";
  const copiesInput = selectedCopies ?? String(storedSettings?.copies ?? 1);

  const copies = Number(copiesInput);
  const copiesValid = Number.isSafeInteger(copies) && copies >= 1 && copies <= 100;
  const bindingType = selectedBinding === undefined ? storedSettings?.bindingType ?? null : selectedBinding;
  const previewKey = bindingEnabled && visibleDocument && copiesValid
    ? JSON.stringify([documentId, colorMode, copies, bindingType, previewRetry]) : null;
  const currentPreview = preview?.key === previewKey ? preview : undefined;
  const previewQuote = currentPreview && "quote" in currentPreview ? currentPreview.quote : undefined;
  const previewError = currentPreview && "error" in currentPreview ? currentPreview.error : undefined;
  const preferredOffer = previewQuote?.offers.find((offer) => offer.printPointId === preferredPointId);
  const previewOffer = preferredOffer ?? previewQuote?.offers.reduce<QuoteOffer | undefined>(
    (best, offer) => !best || offer.total < best.total ? offer : best, undefined,
  );

  useEffect(() => {
    if (!hydrated || storedDocument) return;
    let active = true;
    loadDocument(documentId)
      .then((result) => {
        if (!active) return;
        savePendingDocuments([result]);
        setDocument(result);
      })
      .catch(() => active && setDocumentError(true));
    return () => { active = false; };
  }, [documentId, hydrated, loadDocument, storedDocument]);

  useEffect(() => () => { quoteRequest.current?.abort(); }, [documentId]);

  useEffect(() => {
    if (!previewKey) return;
    const controller = new AbortController();
    const options = { documentId, colorMode, copies, bindingType };
    const timer = window.setTimeout(async () => {
      try {
        const quote = await requestQuote(options, controller.signal);
        if (!quoteMatchesOptions(quote, options) || !quoteIsCurrent(quote)) {
          throw new PointRequestError("Не удалось получить актуальную цену. Повторите расчёт.");
        }
        if (!controller.signal.aborted) setPreview({ key: previewKey, quote });
      } catch (reason) {
        if (!controller.signal.aborted) setPreview({
          key: previewKey,
          error: reason instanceof PointRequestError ? reason : new PointRequestError("Попробуйте рассчитать стоимость ещё раз."),
        });
      }
    }, 250);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [previewKey, documentId, colorMode, copies, bindingType]);

  async function continueOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!visibleDocument || !copiesValid || quoteRequest.current) return;
    const options = { documentId, colorMode, copies, ...(bindingEnabled ? { bindingType } : {}) };
    savePrintOptions(options);
    if (!preferredPointId) {
      router.push(routes.orderPoints(documentId));
      return;
    }
    if (previewQuote && quoteIsCurrent(previewQuote)) {
      if (preferredOffer) saveQuotedPoint(previewQuote, preferredOffer);
      router.push(preferredOffer ? routes.checkout(documentId) : routes.orderPoints(documentId));
      return;
    }

    const controller = new AbortController();
    quoteRequest.current = controller;
    setQuoting(true);
    setQuoteError(null);
    try {
      const quote = await requestQuote(options, controller.signal);
      if (controller.signal.aborted) return;
      if (!quoteMatchesOptions(quote, options) || !quoteIsCurrent(quote)) {
        throw new PointRequestError("Не удалось получить актуальную цену. Повторите расчёт.");
      }
      const offer = quote.offers.find((item) => item.printPointId === preferredPointId);
      if (offer) saveQuotedPoint(quote, offer);
      router.push(offer ? routes.checkout(documentId) : routes.orderPoints(documentId));
    } catch (reason) {
      if (!controller.signal.aborted) {
        setQuoteError(reason instanceof PointRequestError ? reason : new PointRequestError("Не удалось рассчитать стоимость. Попробуйте ещё раз."));
      }
    } finally {
      quoteRequest.current = null;
      setQuoting(false);
    }
  }

  return (
    <section className={styles.workspace} aria-labelledby="configure-title">
      <div className={styles.heading}>
        <h1 id="configure-title">Настройте печать</h1>
        <p>{bindingEnabled ? "Выберите цвет печати, количество копий и переплёт." : "Выберите цвет печати и количество копий."} {preferredPointId
          ? "Затем вы увидите стоимость заказа в выбранном копицентре."
          : "Затем вы увидите стоимость заказа в доступных копицентрах."}</p>
      </div>

      <div className={styles.layout}>
        <form className={styles.formPanel} onSubmit={continueOrder}>
          <div className={styles.documentRow}>
            <span className={styles.fileMark} aria-hidden="true">{sourceFormat ?? "ФАЙЛ"}</span>
            <div>
              <strong>{visibleDocument?.originalName ?? (documentError ? "Файл недоступен" : "Получаем данные файла…")}</strong>
              {visibleDocument ? <span>{sourceFormat} · {visibleDocument.pageCount} стр.</span> : null}
            </div>
          </div>

          {documentError ? (
            <p className={styles.inlineError} role="alert">
              Обновите страницу. Если файл по-прежнему недоступен, загрузите его заново.
            </p>
          ) : null}

          <fieldset className={styles.fieldset} disabled={quoting}>
            <legend>Цвет печати</legend>
            <label className={styles.radioOption}>
              <input
                type="radio"
                name="colorMode"
                value="BW"
                aria-label="Чёрно-белая"
                checked={colorMode === "BW"}
                onChange={() => {
                  setSelectedColorMode("BW");
                }}
              />
              <span><strong>Чёрно-белая</strong><small>Для текста и конспектов</small></span>
            </label>
            <label className={styles.radioOption}>
              <input
                type="radio"
                name="colorMode"
                value="COLOR"
                aria-label="Цветная"
                checked={colorMode === "COLOR"}
                onChange={() => {
                  setSelectedColorMode("COLOR");
                }}
              />
              <span><strong>Цветная</strong><small>Для изображений и презентаций</small></span>
            </label>
          </fieldset>

          <div className={styles.field}>
            <label htmlFor="copies">Количество копий</label>
            <input
              id="copies"
              type="number"
              min="1"
              max="100"
              step="1"
              inputMode="numeric"
              disabled={quoting}
              value={copiesInput}
              aria-invalid={!copiesValid}
              aria-describedby="copies-hint"
              onChange={(event) => {
                setSelectedCopies(event.target.value);
              }}
            />
            <small id="copies-hint" className={!copiesValid ? styles.invalidHint : undefined}>
              {copiesValid ? "От 1 до 100 копий." : "Введите целое число от 1 до 100."}
            </small>
          </div>
          {bindingEnabled && (
            <fieldset className={`${styles.fieldset} ${styles.bindingFieldset}`} disabled={quoting}>
              <legend>Переплёт</legend>
              {bindingChoices.map((choice) => (
                <label key={choice ?? "none"} className={styles.radioOption}>
                  <input type="radio" name="bindingType" value={choice ?? ""} checked={bindingType === choice} onChange={() => setSelectedBinding(choice)} />
                  <span>
                    <strong>{choice ? bindingOptions[choice].label : "Без переплёта"}</strong>
                    {choice && showMockBindingPrices && <small>{money.format(bindingOptions[choice].price / 100)}</small>}
                  </span>
                </label>
              ))}
            </fieldset>
          )}
          {previewKey && (
            <div className={styles.quotePreview} aria-live="polite">
              {previewError ? (
                <>
                  <p role="alert">{previewError.message}</p>
                  {previewError.signIn
                    ? <Link className={styles.backLink} href={`${routes.login}?${new URLSearchParams({ returnTo: routes.configure(documentId) })}`}>Войти</Link>
                    : <button className={styles.retry} type="button" onClick={() => setPreviewRetry((value) => value + 1)}>Повторить расчёт</button>}
                </>
              ) : !previewQuote ? <p>Рассчитываем стоимость…</p>
                : previewOffer ? (
                  <>
                    {preferredOffer && <p>{preferredOffer.name}</p>}
                    <dl>
                      <div><dt>Печать</dt><dd>{formatPreviewPrice(previewOffer.printSubtotal ?? previewOffer.total, !preferredOffer)}</dd></div>
                      {previewQuote.bindingType && <div><dt>Переплёт</dt><dd>{formatPreviewPrice(previewQuote.bindingPrice ?? 0, !preferredOffer)}</dd></div>}
                      <div><dt>Итого</dt><dd>{formatPreviewPrice(previewOffer.total, !preferredOffer)}</dd></div>
                    </dl>
                  </>
                ) : <p>Нет предложений для этих параметров.</p>}
            </div>
          )}
          {quoteError && (
            <p className={styles.inlineError} role="alert">
              {quoteError.message}{quoteError.signIn && <> <Link className={styles.backLink} href={`${routes.login}?${new URLSearchParams({ returnTo: routes.configure(documentId) })}`}>Войти</Link></>}
            </p>
          )}
          <Button className={styles.compare} type="submit" disabled={!visibleDocument || !copiesValid} aria-disabled={quoting || undefined}>
            {quoting ? "Проверяем цену…" : preferredPointId ? "Перейти к подтверждению" : "Сравнить цены"}
          </Button>
        </form>
        <PixelSprite kind="printer" className={styles.scene} />
      </div>
    </section>
  );
}
