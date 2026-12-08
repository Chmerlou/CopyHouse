import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { uploadFormat } from "@/shared/upload-policy";
import { UploadForm, type UploadDocument } from "./upload-form";

const lecturePdf = new File(["pdf"], "lecture.pdf", {
  type: "application/pdf",
});
function uploadedDocument(file: File) {
  return {
    id: `document-${file.name}`,
    originalName: file.name,
    sourceFormat: uploadFormat(file) ?? "PDF",
    pageCountStatus: "EXACT" as const,
    sizeBytes: file.size,
    pageCount: 12,
    createdAt: "2026-11-23T10:00:00.000Z",
  };
}

describe("UploadForm", () => {
  it("rejects a file that is not PDF before upload", async () => {
    const user = userEvent.setup({ applyAccept: false });
    const uploadDocument = vi.fn<UploadDocument>();

    render(<UploadForm uploadDocument={uploadDocument} />);
    await user.upload(
      screen.getByLabelText("Выбрать файл"),
      new File(["text"], "notes.txt", { type: "text/plain" }),
    );

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Выберите файл в формате PDF",
    );
    expect(uploadDocument).not.toHaveBeenCalled();
  });

  it("rejects a PDF larger than 50 MB before upload", async () => {
    const user = userEvent.setup();
    const uploadDocument = vi.fn<UploadDocument>();
    const oversizedPdf = new File(["pdf"], "archive.pdf", {
      type: "application/pdf",
    });
    Object.defineProperty(oversizedPdf, "size", { value: 50 * 1024 * 1024 + 1 });

    render(<UploadForm uploadDocument={uploadDocument} />);
    await user.upload(screen.getByLabelText("Выбрать файл"), oversizedPdf);

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Размер PDF не должен превышать 50 МБ",
    );
    expect(uploadDocument).not.toHaveBeenCalled();
  });

  it("accepts only one PDF per order", async () => {
    const user = userEvent.setup();

    render(<UploadForm />);
    const input = screen.getByLabelText("Выбрать файл");
    expect(input).not.toHaveAttribute("multiple");
    fireEvent.drop(screen.getByTestId("pdf-dropzone"), {
      dataTransfer: { files: [lecturePdf, new File(["pdf"], "slides.pdf", { type: "application/pdf" })] },
    });

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Для одного заказа можно загрузить только один PDF",
    );
    await user.tab();
    expect(input).toHaveFocus();
    fireEvent.change(input, { target: { files: [lecturePdf] } });
    expect(screen.getByText("lecture.pdf")).toBeInTheDocument();
    expect(screen.getByLabelText("Заменить файл")).toBeInTheDocument();
    const upload = screen.getByRole("button", { name: "Загрузить файл" });
    expect(upload).toBeEnabled();
    expect(upload).toHaveFocus();

    await user.tab({ shift: true });
    expect(screen.getByRole("button", { name: "Удалить lecture.pdf" })).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(screen.getByLabelText("Выбрать файл")).toHaveFocus();
  });

  it("replaces the selected file before upload", async () => {
    const user = userEvent.setup();
    const replacement = new File(["pdf"], "slides.pdf", { type: "application/pdf" });

    render(<UploadForm />);
    await user.upload(screen.getByLabelText("Выбрать файл"), lecturePdf);
    await user.upload(screen.getByLabelText("Заменить файл"), replacement);

    expect(screen.queryByText("lecture.pdf")).not.toBeInTheDocument();
    expect(screen.getByText("slides.pdf")).toBeInTheDocument();
  });

  it("uploads the selected file only after confirmation", async () => {
    const user = userEvent.setup();
    const onComplete = vi.fn();
    const uploadDocument = vi.fn<UploadDocument>(async (file, onProgress) => {
      onProgress(100);
      return uploadedDocument(file);
    });

    render(<UploadForm uploadDocument={uploadDocument} onComplete={onComplete} />);
    await user.upload(
      screen.getByLabelText("Выбрать файл"),
      lecturePdf,
    );

    expect(uploadDocument).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Загрузить файл" }));

    expect(await screen.findByText("Загружен")).toBeInTheDocument();
    expect(uploadDocument).toHaveBeenCalledTimes(1);
    expect(onComplete).toHaveBeenCalledWith([
      expect.objectContaining({ id: "document-lecture.pdf" }),
    ]);
    expect(screen.queryByRole("link", { name: "Настроить печать" })).not.toBeInTheDocument();
  });

  it("explains when the server rejects a damaged PDF", async () => {
    const user = userEvent.setup();
    const uploadDocument = vi.fn<UploadDocument>().mockRejectedValue(new Error("INVALID_PDF"));

    render(<UploadForm uploadDocument={uploadDocument} />);
    await user.upload(screen.getByLabelText("Выбрать файл"), lecturePdf);
    await user.click(screen.getByRole("button", { name: "Загрузить файл" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Файл повреждён или не является корректным PDF");
  });

  it("retries a failed upload", async () => {
    const user = userEvent.setup();
    const uploadDocument = vi
      .fn<UploadDocument>()
      .mockRejectedValueOnce(new Error("network"))
      .mockImplementationOnce(async (file) => uploadedDocument(file));

    render(<UploadForm uploadDocument={uploadDocument} />);
    await user.upload(
      screen.getByLabelText("Выбрать файл"),
      lecturePdf,
    );
    await user.click(screen.getByRole("button", { name: "Загрузить файл" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Не удалось загрузить файл. Попробуйте ещё раз.",
    );
    expect(screen.getByRole("button", { name: "Повторить загрузку" })).toHaveFocus();
    await user.keyboard("{Enter}");

    expect(await screen.findByText("Загружен")).toBeInTheDocument();
    expect(uploadDocument).toHaveBeenCalledTimes(2);
  });
});

it.each([
  ["report.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", 12],
  ["photo.jpeg", "image/jpeg", 1],
  ["scan.png", "image/png", 1],
])("uploads %s through the v2 dropzone and shows pages", async (name, type, pages) => {
  const user = userEvent.setup();
  const uploadDocument = vi.fn<UploadDocument>(async (file) => ({ ...uploadedDocument(file), pageCount: pages }));
  render(<UploadForm multiFormat uploadDocument={uploadDocument} />);
  fireEvent.drop(screen.getByTestId("pdf-dropzone"), {
    dataTransfer: { files: [new File(["fixture"], name, { type })] },
  });
  expect(screen.getByText(name)).toBeInTheDocument();
  if (name.endsWith("docx")) expect(screen.getByText(/DOCX будет преобразован/)).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Загрузить файл" }));
  expect(await screen.findByText(`${pages} стр.`)).toBeInTheDocument();
  expect(uploadDocument).toHaveBeenCalledTimes(1);
});

it("shows DOCX conversion, then retries a timeout without losing the file", async () => {
  const user = userEvent.setup();
  const file = new File(["fixture"], "report.docx");
  let rejectConversion!: (error: Error) => void;
  const uploadDocument = vi.fn<UploadDocument>()
    .mockImplementationOnce((_file, progress) => {
      progress(100);
      return new Promise((_resolve, reject) => { rejectConversion = reject; });
    })
    .mockResolvedValueOnce({ ...uploadedDocument(file), pageCount: 3 });

  render(<UploadForm multiFormat uploadDocument={uploadDocument} />);
  await user.upload(screen.getByLabelText("Выбрать файл"), file);
  await user.click(screen.getByRole("button", { name: "Загрузить файл" }));
  expect(screen.getByText("Документ преобразуется в PDF. Это займёт не больше 20 секунд.")).toBeVisible();
  expect(screen.queryByText(/ стр\./)).not.toBeInTheDocument();

  rejectConversion(new Error("CONVERSION_TIMEOUT"));
  expect(await screen.findByRole("alert")).toHaveTextContent("Не удалось обработать файл за 20 секунд");
  expect(screen.queryByText(/Документ преобразуется/)).not.toBeInTheDocument();

  await user.click(screen.getByRole("button", { name: "Повторить загрузку" }));
  expect(await screen.findByText("3 стр.")).toBeVisible();
  expect(uploadDocument.mock.calls[1][0]).toBe(file);
});
