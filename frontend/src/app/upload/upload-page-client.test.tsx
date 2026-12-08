import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import { readPendingDocuments } from "@/shared/order-draft";
import { UploadPageClient } from "./upload-page-client";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("./upload-client", () => ({
  uploadErrorMessages: {},
  uploadDocument: vi.fn(async (file: File) => ({
    id: "document-1",
    originalName: file.name,
    sourceFormat: "PDF",
    pageCountStatus: "EXACT",
    sizeBytes: file.size,
    pageCount: 2,
    createdAt: "2026-11-23T10:00:00.000Z",
  })),
}));

beforeEach(() => {
  push.mockClear();
  sessionStorage.clear();
});

it("opens print settings immediately after a successful upload", async () => {
  const user = userEvent.setup();
  render(<UploadPageClient />);

  await user.upload(screen.getByLabelText("Выбрать файл"), new File(["pdf"], "file.pdf", { type: "application/pdf" }));
  await user.click(screen.getByRole("button", { name: "Загрузить файл" }));

  expect(push).toHaveBeenCalledWith("/configure/document-1");
  expect(readPendingDocuments()[0]?.id).toBe("document-1");
  expect(screen.queryByRole("link", { name: "Настроить печать" })).not.toBeInTheDocument();
});
