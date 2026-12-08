import type { UploadDocument } from "./upload-form";
import { uploadFailure, uploadFormat, type UploadedDocument } from "@/shared/upload-policy";

export const uploadErrorMessages: Readonly<Record<string, string>> = Object.freeze({
  ...uploadFailure,
  UNAUTHORIZED: "Войдите в аккаунт снова, чтобы загрузить файл.",
});

export const uploadDocument: UploadDocument = (file, onProgress) =>
  new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    const body = new FormData();
    body.append("file", file);

    request.open("POST", "/api/documents");
    request.upload.addEventListener("progress", (event) => {
      if (event.lengthComputable) {
        onProgress(Math.round((event.loaded / event.total) * 100));
      }
    });
    request.addEventListener("load", () => {
      if (request.status < 200 || request.status >= 300) {
        try {
          const body: { code?: string } | null = JSON.parse(request.responseText);
          reject(new Error(body?.code ?? "UPLOAD_FAILED"));
        } catch {
          reject(new Error("UPLOAD_FAILED"));
        }
        return;
      }
      try {
        const document = JSON.parse(request.responseText) as UploadedDocument;
        // The current live backend still returns the v1 shape for PDFs.
        if (document.sourceFormat === undefined && document.pageCountStatus === undefined && uploadFormat(file) === "PDF") {
          document.sourceFormat = "PDF";
          document.pageCountStatus = "EXACT";
        }
        if (!document.id || !Number.isInteger(document.pageCount) || document.pageCount < 1 ||
            document.sourceFormat !== uploadFormat(file) || document.pageCountStatus !== "EXACT") {
          throw new Error("INVALID_RESPONSE");
        }
        onProgress(100);
        resolve(document);
      } catch {
        reject(new Error("INVALID_RESPONSE"));
      }
    });
    request.addEventListener("error", () => reject(new Error("NETWORK_ERROR")));
    request.send(body);
  });
