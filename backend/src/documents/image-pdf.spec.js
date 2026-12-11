const { PDFDocument } = require('pdf-lib');
const { imageToPdf } = require('./image-pdf');

it('renders JPEG bytes from a multipart buffer with a nonzero offset', async () => {
  const jpeg = Buffer.from(
    '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACP/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AP7//2Q==',
    'base64',
  );
  const multipart = Buffer.alloc(jpeg.length + 16);
  jpeg.copy(multipart, 16);

  const converted = await imageToPdf(multipart.subarray(16), 'JPEG');

  expect((await PDFDocument.load(converted)).getPageCount()).toBe(1);
});
