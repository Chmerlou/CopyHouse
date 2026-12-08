import { NextRequest, NextResponse } from "next/server";
import { apiError } from "@/shared/auth/http";
import { getCurrentUser, apiBaseUrl, dataSource, SESSION_COOKIE } from "@/shared/auth/server";
import { MAX_UPLOAD_BYTES, uploadFormat } from "@/shared/upload-policy";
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

  if (file.size > MAX_UPLOAD_BYTES) {
    return apiError("FILE_TOO_LARGE", "Максимальный размер файла — 50 МБ", 413);
  }
  if (uploadFormat(file) !== "PDF") {
    return apiError("UNSUPPORTED_FILE_TYPE", "Поддерживается только PDF", 415);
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
