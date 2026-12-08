import type { ApiSchema } from "@/shared/api/contract";
import { orderStatusLabel } from "@/shared/order-status";
import styles from "../order-flow.module.css";

const steps = ["PAID", "PRINTING", "READY", "ISSUED"] as const;

export function OrderTimeline({ status }: { status?: ApiSchema<"OrderStatus"> }) {
  const stepIndex = steps.findIndex((step) => step === status);
  if (status && stepIndex < 0) {
    return <p className={styles.status} data-status={status}>{orderStatusLabel(status)}</p>;
  }

  return (
    <ol className={styles.progress} aria-label="Этапы заказа">
      {steps.map((step, index) => (
        <li key={step} data-reached={index <= stepIndex} aria-current={index === stepIndex ? "step" : undefined}>
          {step === "READY" ? "К выдаче" : orderStatusLabel(step)}
        </li>
      ))}
    </ol>
  );
}
