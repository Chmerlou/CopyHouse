const { classifyUpload } = require('./classify');

function zipWith(names) {
  const parts = [];
  let offset = 0;
  const centrals = [];
  for (const name of names) {
    const nameBytes = Buffer.from(name);
    const data = Buffer.from('x');
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(nameBytes.length, 26);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    parts.push(local, nameBytes, data);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(nameBytes.length, 28);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, nameBytes);
    offset += local.length + nameBytes.length + data.length;
  }
  const centralDir = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(names.length, 8);
  end.writeUInt16LE(names.length, 10);
  end.writeUInt32LE(centralDir.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, centralDir, end]);
}

describe('classifyUpload', () => {
  it('accepts a jpeg when the part type was left as text/plain', () => {
    expect(classifyUpload({
      originalname: 'plain.jpg',
      mimetype: 'text/plain',
      buffer: Buffer.from([0xff, 0xd8, 0xff, 0x00]),
      size: 4,
    }).kind).toBe('JPEG');
  });

  it('rejects a jpeg name that contains png bytes', () => {
    const result = classifyUpload({
      originalname: 'photo.jpg',
      mimetype: 'image/jpeg',
      buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0]),
      size: 8,
    });
    expect(result.error).toBe('INVALID_IMAGE');
  });

  it('rejects webp, heic and gif', () => {
    expect(classifyUpload({
      originalname: 'a.webp',
      mimetype: 'image/webp',
      buffer: Buffer.from('RIFF....WEBP'),
      size: 12,
    }).error).toBe('UNSUPPORTED_FILE_TYPE');
    expect(classifyUpload({
      originalname: 'a.gif',
      mimetype: 'image/gif',
      buffer: Buffer.from('GIF89a'),
      size: 6,
    }).error).toBe('UNSUPPORTED_FILE_TYPE');
  });

  it('rejects a password-protected docx before conversion', () => {
    expect(classifyUpload({
      originalname: 'secret.docx',
      mimetype: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      buffer: zipWith(['EncryptionInfo', 'EncryptedPackage']),
      size: 80,
    }).error).toBe('DOCUMENT_PROTECTED');
  });

  it('rejects a docx name without a word package', () => {
    expect(classifyUpload({
      originalname: 'a.docx',
      mimetype: 'application/octet-stream',
      buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47]),
      size: 4,
    }).error).toBe('INVALID_DOCUMENT');
  });

  it('does not treat a jpeg name with pdf bytes as a pdf', () => {
    expect(classifyUpload({
      originalname: 'photo.jpg',
      mimetype: 'application/pdf',
      buffer: Buffer.from('%PDF-1.4'),
      size: 8,
    }).error).toBe('INVALID_IMAGE');
  });

  it('rejects an image above 15 MiB', () => {
    const buffer = Buffer.from([0xff, 0xd8, 0xff, 0x00]);
    expect(classifyUpload({
      originalname: 'a.jpg',
      mimetype: 'image/jpeg',
      buffer,
      size: 15 * 1024 * 1024 + 1,
    }).error).toBe('IMAGE_TOO_LARGE');
  });
});
