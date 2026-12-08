import { NextResponse } from "next/server";

export function fieldError(field: string, message: string) {
  return NextResponse.json({
    statusCode: 400,
    code: "VALIDATION_ERROR",
    error: "Bad Request",
    message: "Проверьте заполненные поля",
    details: [{ field, message }],
  }, { status: 400 });
}
