const { spawn } = require('child_process');
const fs = require('fs/promises');
const os = require('os');
const path = require('path');

const CONVERT_TIMEOUT_MS = 20000;

async function convertDocxToPdf(buffer, timeoutMs = CONVERT_TIMEOUT_MS) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'copyhouse-'));
  const input = path.join(dir, 'input.docx');
  await fs.writeFile(input, buffer);
  try {
    await runSoffice(dir, input, timeoutMs);
    return await fs.readFile(path.join(dir, 'input.pdf'));
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}

function runSoffice(dir, input, timeoutMs) {
  return new Promise((resolve, reject) => {
    const child = spawn('soffice', [
      '--headless',
      '--norestore',
      '--convert-to',
      'pdf',
      '--outdir',
      dir,
      input,
    ], { stdio: 'ignore' });
    let settled = false;
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      finish(reject, Object.assign(new Error('timeout'), { code: 'TIMEOUT' }));
    }, timeoutMs);
    const finish = (callback, value) => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timer);
      callback(value);
    };
    child.on('error', (error) => finish(reject, error));
    child.on('exit', (code) => {
      if (code === 0) {
        finish(resolve);
        return;
      }
      finish(reject, Object.assign(new Error('convert'), { code: 'FAILED' }));
    });
  });
}

module.exports = { CONVERT_TIMEOUT_MS, convertDocxToPdf };
