// @vitest-environment node
import { NextRequest, NextResponse } from "next/server";
import { beforeEach, expect, it, vi } from "vitest";
import { mockOrderStore, resetMockOrderStore } from "@/app/api/orders/mock-store";
const auth = vi.hoisted(() => ({ user: { id: "client-id", role: "CLIENT", city: "Москва" } as { id: string; role: string; city: string } | null, mode: "mock" }));
vi.mock("@/shared/auth/server", () => ({
  getCurrentUser: async () => auth.user,
  get dataSource() { return auth.mode; },
  apiBaseUrl: "http://localhost:3000/api",
  SESSION_COOKIE: "copyhouse_session",
}));
vi.mock("@/shared/auth/http", () => ({
  apiError: (code: string, message: string, status = 400) => NextResponse.json({ code, message }, { status }),
  readJson: async (request: Request) => request.json(),
}));
import { POST } from "./route";
import { POST as quote } from "../quotes/route";

beforeEach(() => {
  resetMockOrderStore();
  auth.mode = "mock";
  auth.user = { id: "client-id", role: "CLIENT", city: "Москва" };
});
function upload(name: string, type: string, content: BlobPart = "fixture") {
  const body = new FormData();
  body.set("file", new File([content], name, { type }));
  return POST(new NextRequest("http://localhost/api/documents", { method: "POST", body }));
}
it.each([
  ["report.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", 12, "DOCX", "PK\x03\x04word/document.xml"],
  ["photo.jpg", "", 1, "JPEG", Uint8Array.of(0xff, 0xd8, 0xff)],
  ["scan.png", "image/png", 1, "PNG", Uint8Array.of(0x89, 0x50, 0x4e, 0x47)],
  ["original.pdf", "application/pdf", 12, "PDF", "%PDF-"],
])("stores %s and uses its page count for pricing", async (name, type, pages, format, bytes) => {
  const response = await upload(name, type, bytes);
  expect(response.status).toBe(201);
  const document = await response.json();
  expect(document).toMatchObject({ pageCount: pages, sourceFormat: format, pageCountStatus: "EXACT" });
  expect(mockOrderStore.documents.get(document.id)?.originalName).toBe(name);
  const priced = await quote(new NextRequest("http://localhost/api/quotes", {
    method: "POST", body: JSON.stringify({ documentId: document.id, colorMode: "BW", copies: 2 }),
  }));
  const result = await priced.json();
  expect(result.pageCount).toBe(pages);
  expect(result.offers.length).toBeGreaterThan(0);
  expect(result.offers[0].total).toBe(pages * 2 * result.offers[0].pricePerPage);
});
it("rejects unsupported and empty files", async () => {
  expect((await upload("file.txt", "text/plain")).status).toBe(415);
  const wrongImage = await upload("fake.jpg", "image/jpeg", "%PDF-");
  expect(wrongImage.status).toBe(400);
  expect(await wrongImage.json()).toMatchObject({ code: "INVALID_IMAGE", error: "Bad Request" });
  const emptyPdf = await upload("empty.pdf", "application/pdf", "");
  expect(await emptyPdf.json()).toMatchObject({ code: "EMPTY_PDF" });
  expect(mockOrderStore.documents.size).toBe(0);
});
it("rejects images above 15 MiB with the v2 error", async () => {
  const response = await upload("large.png", "image/png", new Uint8Array(15 * 1024 * 1024 + 1));
  expect(response.status).toBe(413);
  expect(await response.json()).toMatchObject({
    code: "IMAGE_TOO_LARGE",
    error: "Payload Too Large",
    message: "Максимальный размер изображения — 15 МБ",
  });
  expect(mockOrderStore.documents.size).toBe(0);
});

it("keeps new formats out of the PDF live adapter", async () => {
  auth.mode = "live";
  expect((await upload("photo.png", "image/png")).status).toBe(415);
});
it("requires an authenticated client", async () => {
  auth.user = null;
  expect((await upload("photo.png", "image/png")).status).toBe(401);
  auth.user = { id: "provider", role: "PRINT_PROVIDER", city: "Москва" };
  expect((await upload("photo.png", "image/png")).status).toBe(403);
});
