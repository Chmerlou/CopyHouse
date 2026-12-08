"use client";

import { useRouter } from "next/navigation";
import { saveUploadedDocument } from "@/shared/order-draft";
import { routes } from "@/shared/routes";
import { UploadForm } from "./upload-form";

export function UploadPageClient({ multiFormat = false }: { multiFormat?: boolean }) {
  const router = useRouter();
  return <UploadForm multiFormat={multiFormat} onComplete={([document]) => {
    if (!document) return;
    saveUploadedDocument(document);
    router.push(routes.configure(document.id));
  }} />;
}
