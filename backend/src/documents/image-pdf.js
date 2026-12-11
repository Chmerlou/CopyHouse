const { PDFDocument } = require('pdf-lib');

const A4_WIDTH = 595.28;
const A4_HEIGHT = 841.89;
const POINT_PER_PIXEL = 72 / 96;

async function imageToPdf(buffer, kind) {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([A4_WIDTH, A4_HEIGHT]);
  // pdf-lib читает весь ArrayBuffer, а не срез multipart.
  const bytes = Uint8Array.from(buffer);
  const image = kind === 'JPEG' ? await pdf.embedJpg(bytes) : await pdf.embedPng(bytes);
  const naturalWidth = image.width * POINT_PER_PIXEL;
  const naturalHeight = image.height * POINT_PER_PIXEL;
  const scale = Math.min(A4_WIDTH / naturalWidth, A4_HEIGHT / naturalHeight, 1);
  const width = naturalWidth * scale;
  const height = naturalHeight * scale;
  page.drawImage(image, {
    x: (A4_WIDTH - width) / 2,
    y: (A4_HEIGHT - height) / 2,
    width,
    height,
  });
  return Buffer.from(await pdf.save());
}

module.exports = { imageToPdf };
