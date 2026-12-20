import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const ROOT = process.cwd();
const DIST = path.join(ROOT, 'dist');

fs.rmSync(DIST, { recursive: true, force: true });
fs.mkdirSync(DIST, { recursive: true });

// Copy static root files verbatim
for (const file of ['index.html', '_headers']) {
  const src = path.join(ROOT, file);
  if (fs.existsSync(src)) {
    fs.copyFileSync(src, path.join(DIST, file));
  }
}

// Pure-Node TAR.GZ extractor (zero external dependencies)
const gzBuf = fs.readFileSync(path.join(ROOT, 'assets.tar.gz'));
const tarBuf = zlib.gunzipSync(gzBuf);

let offset = 0;
let extracted = 0;
while (offset + 512 <= tarBuf.length) {
  const header = tarBuf.subarray(offset, offset + 512);
  offset += 512;

  // Two consecutive zero blocks mark end of archive
  let allZero = true;
  for (let i = 0; i < 512; i++) {
    if (header[i] !== 0) {
      allZero = false;
      break;
    }
  }
  if (allZero) break;

  const rawName = header.subarray(0, 100).toString('utf8').replace(/\0.*$/, '');
  const rawPrefix = header.subarray(345, 500).toString('utf8').replace(/\0.*$/, '');
  const relName = rawPrefix ? `${rawPrefix}/${rawName}` : rawName;
  const sizeStr = header.subarray(124, 136).toString('utf8').replace(/\0.*$/, '').trim();
  const size = sizeStr ? parseInt(sizeStr, 8) : 0;
  const typeFlag = header[156];

  const fileData = tarBuf.subarray(offset, offset + size);
  const paddedSize = Math.ceil(size / 512) * 512;
  offset += paddedSize;

  if (!relName || relName.includes('..') || path.isAbsolute(relName)) continue;

  const outPath = path.join(DIST, relName);
  if (typeFlag === 53) {
    // Directory ('5')
    fs.mkdirSync(outPath, { recursive: true });
  } else if (typeFlag === 0 || typeFlag === 48) {
    // Regular file ('\0' or '0')
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, fileData);
    extracted++;
  }
}

console.log(`[eduverse-build] Ready: copied index.html and extracted ${extracted} asset files to dist/`);
