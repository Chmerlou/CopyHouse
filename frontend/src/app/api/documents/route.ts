import { NextRequest, NextResponse } from "next/server";
import { apiError } from "@/shared/auth/http";
import { getCurrentUser, apiBaseUrl, dataSource, SESSION_COOKIE } from "@/shared/auth/server";
import { isImage, MAX_IMAGE_BYTES, MAX_UPLOAD_BYTES, uploadFailure, uploadFormat } from "@/shared/upload-policy";
import { uploadMockDocument } from "./mock-upload";

export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return apiError("UNAUTHORIZED", "Требуется авторизация", 401);
  if (user.role !== "CLIENT") return apiError("FORBIDDEN", "Недостаточно прав", 403);

  const body = await request.formData();
  const file = body.get("file");
  if (!(file instanceof File)) {
    return apiError("VALIDATION_ERROR", "Приложите файл");
  }
  if (dataSource === "mock") return uploadMockDocument(file);

  if (isImage(uploadFormat(file)) && file.size > MAX_IMAGE_BYTES) {
    return apiError("IMAGE_TOO_LARGE", uploadFailure.IMAGE_TOO_LARGE, 413);
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return apiError("FILE_TOO_LARGE", uploadFailure.FILE_TOO_LARGE, 413);
  }

  const token = request.cookies.get(SESSION_COOKIE)?.value;
  const upload = new FormData();
  upload.append("file", file);
  try {
    const backend = await fetch(`${apiBaseUrl}/documents`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}` },
      body: upload,
    });
    return NextResponse.json(await backend.json(), { status: backend.status });
  } catch {
    return apiError("INTERNAL_ERROR", "Не удалось выполнить операцию", 500);
  }
}
