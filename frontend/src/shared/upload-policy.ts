import type { components, operations } from "./api/schema-v2";

export type UploadedDocument = operations["uploadDocument"]["responses"][201]["content"]["application/json"];
export type UploadError = components["schemas"]["Error"];
type SourceFormat = UploadedDocument["sourceFormat"];

export const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;
export const MAX_IMAGE_BYTES = 15 * 1024 * 1024;
const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const PDF_MIME = "application/pdf";

export const uploadAccept = `${PDF_MIME},.pdf,${DOCX_MIME},.docx,image/jpeg,.jpg,.jpeg,image/png,.png`;
export const uploadLimitsText = "Один файл на заказ. PDF и DOCX — до 50 МБ, JPEG и PNG — до 15 МБ.";

export function isImage(format: SourceFormat | null): boolean {
  return format === "JPEG" || format === "PNG";
}

export function uploadMime(file: { type: string }) {
  const mime = file.type.split(";", 1)[0].trim().toLowerCase();
  // Browsers send this multipart placeholder when the file has no MIME type.
  return mime === "application/octet-stream" ? "" : mime;
}

export function uploadFormat(file: { name: string; type: string }): SourceFormat | null {
  const name = file.name.toLowerCase();
  const mime = uploadMime(file);
  if (name.endsWith(".docx") || mime === DOCX_MIME) return "DOCX";
  if (name.endsWith(".jpeg") || name.endsWith(".jpg")) return "JPEG";
  if (name.endsWith(".png")) return "PNG";
  if (name.endsWith(".pdf") || mime === PDF_MIME) return "PDF";
  return null;
}

export const uploadFailure = {
  INVALID_PDF: "Файл повреждён или не является корректным PDF",
  EMPTY_PDF: "В документе нет страниц",
  INVALID_DOCUMENT: "Файл повреждён или не является документом DOCX",
  EMPTY_DOCUMENT: "В документе нет страниц",
  DOCUMENT_PROTECTED: "Снимите пароль с документа и загрузите его снова",
  INVALID_IMAGE: "Файл повреждён или не является изображением JPEG или PNG",
  FILE_TOO_LARGE: "Максимальный размер файла — 50 МБ",
  IMAGE_TOO_LARGE: "Максимальный размер изображения — 15 МБ",
  UNSUPPORTED_FILE_TYPE: "Поддерживается только PDF, DOCX, JPEG и PNG",
  CONVERSION_TIMEOUT: "Не удалось обработать файл за 20 секунд. Попробуйте ещё раз",
  CONVERSION_FAILED: "Не удалось преобразовать документ. Попробуйте ещё раз",
} satisfies Partial<Record<UploadError["code"], string>>;

export function mimeMismatch(format: SourceFormat, mime: string) {
  if (!mime) return null;
  if (format === "DOCX" && mime !== DOCX_MIME) return "INVALID_DOCUMENT";
  if (format === "JPEG" && mime !== "image/jpeg") return "INVALID_IMAGE";
  if (format === "PNG" && mime !== "image/png") return "INVALID_IMAGE";
  return null;
}

export function validateUpload(file: File, multiFormat: boolean): string | null {
  const format = uploadFormat(file);
  if (!format || (!multiFormat && format !== "PDF")) {
    return multiFormat ? uploadFailure.UNSUPPORTED_FILE_TYPE : "Выберите файл в формате PDF";
  }
  const mismatch = mimeMismatch(format, uploadMime(file));
  if (mismatch) return uploadFailure[mismatch];
  if (!file.size) return "Файл пуст. Выберите другой файл.";
  if (isImage(format) && file.size > MAX_IMAGE_BYTES) return uploadFailure.IMAGE_TOO_LARGE;
  if (file.size > MAX_UPLOAD_BYTES) return multiFormat
    ? uploadFailure.FILE_TOO_LARGE
    : "Размер PDF не должен превышать 50 МБ";
  return null;
}
