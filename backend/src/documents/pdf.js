const { PDFDocument } = require('pdf-lib');
const { looksLikePdf } = require('./classify');

async function countPdfPages(buffer) {
  const document = await PDFDocument.load(buffer, { ignoreEncryption: false });
  return document.getPageCount();
}

module.exports = { looksLikePdf, countPdfPages };
