const fs = require('fs/promises');
const path = require('path');
const { randomUUID } = require('crypto');
const { Injectable, Inject } = require('@nestjs/common');
const { PrismaService } = require('../prisma/prisma.service');
const { apiError } = require('../common/api-error');
const { countPdfPages } = require('./pdf');
const { classifyUpload } = require('./classify');
const { convertDocxToPdf } = require('./convert-docx');
const { documentName } = require('./filename');
const { imageToPdf } = require('./image-pdf');
const { fileAccess, qualifyingOrderWhere } = require('./access');

const SOURCE_MIME = {
  PDF: 'application/pdf',
  DOCX: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  JPEG: 'image/jpeg',
  PNG: 'image/png',
};

@Injectable()
class DocumentsService {
  constructor(prisma) {
    this.prisma = prisma;
    this.convertDocx = convertDocxToPdf;
    this.renderImage = imageToPdf;
  }

  async upload(user, file) {
    if (!file || !file.buffer) {
      throw apiError('VALIDATION_ERROR', {
        details: [{ field: 'file', message: 'Приложите файл' }],
      });
    }
    const classified = classifyUpload(file);
    if (classified.error === 'VALIDATION_ERROR') {
      throw apiError('VALIDATION_ERROR', {
        details: [{ field: 'file', message: 'Приложите файл' }],
      });
    }
    if (classified.error) {
      throw apiError(classified.error);
    }

    const prepared = await this.prepare(classified.kind, file);
    const id = randomUUID();
    const sourceKey = path.posix.join('documents', `${id}${sourceExtension(classified.kind)}`);
    const printKey = classified.kind === 'PDF' ? sourceKey : path.posix.join('documents', `${id}.pdf`);
    const written = [];
    try {
      await this.writeBytes(sourceKey, prepared.source);
      written.push(sourceKey);
      if (printKey !== sourceKey) {
        await this.writeBytes(printKey, prepared.print);
        written.push(printKey);
      }
      const document = await this.prisma.document.create({
        data: {
          id,
          userId: user.id,
          originalName: file.originalname || defaultName(classified.kind),
          sourceStorageKey: sourceKey,
          printStorageKey: printKey,
          mimeType: SOURCE_MIME[classified.kind],
          sourceFormat: classified.kind,
          sizeBytes: file.size || file.buffer.length,
          pageCount: prepared.pageCount,
          pageCountStatus: 'EXACT',
        },
      });
      return toDocument(document);
    } catch (error) {
      await Promise.all(written.map((key) => fs.unlink(this.absolutePath(key)).catch(() => undefined)));
      throw error;
    }
  }

  async prepare(kind, file) {
    if (kind === 'PDF') {
      let pageCount;
      try {
        pageCount = await countPdfPages(file.buffer);
      } catch {
        throw apiError('INVALID_PDF');
      }
      if (!pageCount || pageCount < 1) {
        throw apiError('EMPTY_PDF');
      }
      return { source: file.buffer, print: file.buffer, pageCount };
    }
    if (kind === 'DOCX') {
      return this.prepareDocx(file.buffer);
    }
    try {
      const print = await withTimeout(this.renderImage(file.buffer, kind), 20000);
      return { source: file.buffer, print, pageCount: 1 };
    } catch (error) {
      if (error && error.code === 'TIMEOUT') {
        throw apiError('CONVERSION_TIMEOUT');
      }
      throw apiError('CONVERSION_FAILED');
    }
  }

  async prepareDocx(buffer) {
    let pdf;
    try {
      pdf = await this.convertDocx(buffer);
    } catch (error) {
      if (error && error.code === 'TIMEOUT') {
        throw apiError('CONVERSION_TIMEOUT');
      }
      throw apiError('CONVERSION_FAILED');
    }
    let pageCount;
    try {
      pageCount = await countPdfPages(pdf);
    } catch {
      throw apiError('CONVERSION_FAILED');
    }
    if (!pageCount || pageCount < 1) {
      throw apiError('EMPTY_DOCUMENT');
    }
    return { source: buffer, print: pdf, pageCount };
  }

  async writeBytes(storageKey, bytes) {
    const absolutePath = this.absolutePath(storageKey);
    await fs.mkdir(path.dirname(absolutePath), { recursive: true });
    await fs.writeFile(absolutePath, bytes);
  }

  async getOwn(user, documentId) {
    const document = await this.findDocument(documentId);
    if (!document) {
      throw apiError('NOT_FOUND');
    }
    if (document.userId !== user.id) {
      throw apiError('DOCUMENT_NOT_OWNER');
    }
    return toDocument(document);
  }

  async openFile(user, documentId) {
    const document = await this.findDocument(documentId);
    let qualifyingOrder = null;
    if (document && user.role === 'PrintProvider') {
      qualifyingOrder = await this.prisma.order.findFirst({
        where: qualifyingOrderWhere(document.id, user.id),
      });
    }

    const decision = fileAccess({ document, user, qualifyingOrder });
    if (decision !== 'OK') {
      throw apiError(decision);
    }

    const forPoint = user.role === 'PrintProvider';
    const storageKey = forPoint ? document.printStorageKey : document.sourceStorageKey;
    const originalName = documentName(document.originalName);
    return {
      absolutePath: this.absolutePath(storageKey),
      originalName: forPoint ? pdfDownloadName(originalName) : originalName,
      contentType: forPoint ? 'application/pdf' : document.mimeType,
    };
  }

  findDocument(documentId) {
    if (!isUuid(documentId)) {
      return Promise.resolve(null);
    }
    return this.prisma.document.findUnique({ where: { id: documentId } });
  }

  absolutePath(storageKey) {
    const root = path.resolve(process.env.UPLOAD_DIR || path.join(process.cwd(), 'uploads'));
    const full = path.resolve(root, storageKey);
    if (full !== root && !full.startsWith(root + path.sep)) {
      throw apiError('INTERNAL_ERROR');
    }
    return full;
  }
}

Inject(PrismaService)(DocumentsService, undefined, 0);

function toDocument(document) {
  return {
    id: document.id,
    originalName: documentName(document.originalName),
    sourceFormat: document.sourceFormat,
    sizeBytes: document.sizeBytes,
    pageCount: document.pageCount,
    pageCountStatus: document.pageCountStatus,
    createdAt: document.createdAt.toISOString(),
  };
}

function sourceExtension(kind) {
  if (kind === 'DOCX') return '.docx';
  if (kind === 'JPEG') return '.jpg';
  if (kind === 'PNG') return '.png';
  return '.pdf';
}

function defaultName(kind) {
  return `document${sourceExtension(kind)}`;
}

function pdfDownloadName(originalName) {
  const source = originalName || 'document';
  const base = source.replace(/\.[^.]+$/, '') || 'document';
  return `${base}.pdf`;
}

function withTimeout(promise, ms) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      const error = new Error('timeout');
      error.code = 'TIMEOUT';
      reject(error);
    }, ms);
    Promise.resolve(promise).then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

function isUuid(value) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value || '',
  );
}

module.exports = { DocumentsService };
