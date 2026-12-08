import { notFound } from "next/navigation";
import { SprintPreview } from "./sprint-preview";

export default function SprintPreviewPage() {
  if (process.env.NODE_ENV === "production") notFound();

  return <SprintPreview />;
}
