import { describe, expect, it } from "vitest";
import { MAX_IMAGE_BYTES, uploadFormat, validateUpload } from "./upload-policy";

describe("v2 upload policy", () => {
  it.each([
    ["report.DOCX", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "DOCX"],
    ["photo.jpg", "image/jpeg", "JPEG"],
    ["photo.jpeg", "", "JPEG"],
    ["scan.png", "image/png", "PNG"],
    ["original.pdf", "application/pdf", "PDF"],
  ])("accepts %s on mocks", (name, type, label) => {
    const file = new File(["fixture"], name, { type });
    expect(uploadFormat(file)).toBe(label);
    expect(validateUpload(file, true)).toBeNull();
  });

  it("rejects unsupported, empty, oversized and mismatched files", () => {
    expect(validateUpload(new File(["x"], "report.doc"), true)).toBeTruthy();
    expect(validateUpload(new File([], "empty.docx"), true)).toContain("пуст");
    expect(validateUpload(new File(["x"], "fake.png", { type: "text/plain" }), true)).toBeTruthy();
    const file = new File(["x"], "large.png", { type: "image/png" });
    Object.defineProperty(file, "size", { value: MAX_IMAGE_BYTES + 1 });
    expect(validateUpload(file, true)).toContain("15 МБ");
    expect(validateUpload(new File(["x"], "photo.png", { type: "image/png" }), false)).toContain("PDF");
  });
});
