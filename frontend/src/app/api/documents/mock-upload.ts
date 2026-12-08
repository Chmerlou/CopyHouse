import { randomUUID } from "node:crypto";
import { STATUS_CODES } from "node:http";
import { NextResponse } from "next/server";
import { mockOrderStore } from "@/app/api/orders/mock-store";
import {
  isImage,
  MAX_IMAGE_BYTES,
  MAX_UPLOAD_BYTES,
  mimeMismatch,
  uploadFailure,
  uploadFormat,
  uploadMime,
  type UploadedDocument,
  type UploadError,
} from "@/shared/upload-policy";

function rejectUpload(code: keyof typeof uploadFailure, status: 400 | 413 | 415) {
  return NextResponse.json({
    statusCode: status,
    code,
    error: STATUS_CODES[status],
    message: uploadFailure[code],
  } satisfies UploadError, { status });
}

export async function uploadMockDocument(file: File) {
  const hint = uploadFormat(file);
  if (isImage(hint) && file.size > MAX_IMAGE_BYTES) return rejectUpload("IMAGE_TOO_LARGE", 413);
  if (file.size > MAX_UPLOAD_BYTES) return rejectUpload("FILE_TOO_LARGE", 413);

  // The mock checks signatures and returns fixture pages. The backend parses and converts files.
  const header = Buffer.from(await file.slice(0, 5).arrayBuffer());
  const pdf = header.equals(Buffer.from("%PDF-"));
  const jpeg = header.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]));
  const png = header.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  const zip = header.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]));
  const format = hint ?? (pdf ? "PDF" : null);

  if (!format) {
    if (jpeg || png) return rejectUpload("INVALID_IMAGE", 400);
    if (zip && Buffer.from(await file.arrayBuffer()).includes("word/")) return rejectUpload("INVALID_DOCUMENT", 400);
    return rejectUpload("UNSUPPORTED_FILE_TYPE", 415);
  }
  const mismatch = mimeMismatch(format, uploadMime(file));
  if (mismatch) return rejectUpload(mismatch, 400);

  if (format === "PDF") {
    if (!file.size) return rejectUpload("EMPTY_PDF", 400);
    if (!pdf) return rejectUpload("INVALID_PDF", 400);
  }
  if (format === "DOCX" && (!zip || !Buffer.from(await file.arrayBuffer()).includes("word/"))) {
    return rejectUpload("INVALID_DOCUMENT", 400);
  }
  if ((format === "JPEG" && !jpeg) || (format === "PNG" && !png)) {
    return rejectUpload("INVALID_IMAGE", 400);
  }

  const document = {
    id: randomUUID(),
    originalName: file.name,
    sourceFormat: format,
    sizeBytes: file.size,
    pageCount: isImage(format) ? 1 : 12,
    pageCountStatus: "EXACT",
    createdAt: new Date().toISOString(),
  } satisfies UploadedDocument;

  mockOrderStore.documents.set(document.id, document);
  return NextResponse.json(document, { status: 201 });
}
