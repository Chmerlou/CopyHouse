const { classifyUpload } = require('./classify');

describe('classifyUpload', () => {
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
