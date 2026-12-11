const PDF_MAGIC = Buffer.from('%PDF');
const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const LOCAL_HEADER = Buffer.from([0x50, 0x4b, 0x03, 0x04]);
const PDF_LIMIT = 52428800;
const IMAGE_LIMIT = 15728640;

function classifyUpload(file) {
  if (!file || !file.buffer) {
    return { error: 'VALIDATION_ERROR' };
  }
  const name = typeof file.originalname === 'string' ? file.originalname.toLowerCase() : '';
  const mime = cleanMime(file.mimetype);
  const buffer = file.buffer;
  const size = file.size || buffer.length;
  const entries = zipNames(buffer);
  const hasWord = entries.some((entry) => entry === 'word/' || entry.startsWith('word/'));
  const docxSignature = buffer.length >= 2 && buffer[0] === 0x50 && buffer[1] === 0x4b && hasWord;
  const jpegMagic = buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  const pngMagic = buffer.length >= 4 && buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47;
  const pdfMagic = buffer.length >= 4 && buffer.subarray(0, 4).equals(PDF_MAGIC);

  if (name.endsWith('.docx') || mime === DOCX_MIME) {
    if (isProtected(entries)) {
      return { error: 'DOCUMENT_PROTECTED' };
    }
    const mimeOk = mimeAbsent(mime) || mime === DOCX_MIME;
    if (docxSignature && mimeOk) {
      return size > PDF_LIMIT ? { error: 'FILE_TOO_LARGE' } : { kind: 'DOCX', size };
    }
    return { error: 'INVALID_DOCUMENT' };
  }

  const jpegName = name.endsWith('.jpg') || name.endsWith('.jpeg');
  const pngName = name.endsWith('.png');
  if (jpegName || pngName) {
    if (size > IMAGE_LIMIT) {
      return { error: 'IMAGE_TOO_LARGE' };
    }
    if (jpegName && jpegMagic && (mimeAbsent(mime) || mime === 'image/jpeg')) {
      return { kind: 'JPEG', size };
    }
    if (pngName && pngMagic && (mimeAbsent(mime) || mime === 'image/png')) {
      return { kind: 'PNG', size };
    }
    return { error: 'INVALID_IMAGE' };
  }

  if (pdfMagic || name.endsWith('.pdf') || mime === 'application/pdf') {
    return size > PDF_LIMIT ? { error: 'FILE_TOO_LARGE' } : { kind: 'PDF', size };
  }

  if (jpegMagic || pngMagic) {
    return size > IMAGE_LIMIT ? { error: 'IMAGE_TOO_LARGE' } : { error: 'INVALID_IMAGE' };
  }

  if (docxSignature) {
    return { error: 'INVALID_DOCUMENT' };
  }

  return { error: 'UNSUPPORTED_FILE_TYPE' };
}

function looksLikePdf(file) {
  if (!file || !file.buffer) {
    return false;
  }
  const name = typeof file.originalname === 'string' ? file.originalname.toLowerCase() : '';
  const byName = name.endsWith('.pdf');
  const byMime = cleanMime(file.mimetype) === 'application/pdf';
  const byMagic = file.buffer.length >= 4 && file.buffer.subarray(0, 4).equals(PDF_MAGIC);
  return byName || byMime || byMagic;
}

function mimeAbsent(mime) {
  return mime === '' || mime === 'application/octet-stream' || mime === 'text/plain';
}

function isProtected(entries) {
  return entries.some((entry) => {
    const base = entry.split('/').pop();
    return base === 'EncryptionInfo' || base === 'EncryptedPackage';
  });
}

function cleanMime(value) {
  if (typeof value !== 'string') {
    return '';
  }
  return value.split(';')[0].trim().toLowerCase();
}

function zipNames(buffer) {
  const names = [];
  if (!buffer || buffer.length < 30 || buffer[0] !== 0x50 || buffer[1] !== 0x4b) {
    return names;
  }
  let offset = 0;
  while (offset < buffer.length - 30) {
    const found = buffer.indexOf(LOCAL_HEADER, offset);
    if (found < 0 || found + 30 > buffer.length) {
      break;
    }
    const nameLength = buffer.readUInt16LE(found + 26);
    if (found + 30 + nameLength > buffer.length) {
      break;
    }
    names.push(buffer.subarray(found + 30, found + 30 + nameLength).toString('utf8'));
    offset = found + 4;
  }
  return names;
}

module.exports = { classifyUpload, looksLikePdf };
