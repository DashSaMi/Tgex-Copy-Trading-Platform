/**
 * Writes sibling .br and .gz files for compressible build output.
 * Production (Node and Apache) serves these instead of compressing on every request.
 */
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';

const root = path.resolve(process.cwd(), 'dist');
const minBytes = 1024;
const extensions = new Set(['.js', '.css', '.svg', '.json', '.html', '.xml', '.txt']);

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (extensions.has(path.extname(entry.name))) out.push(full);
  }
  return out;
}

const files = walk(root);
let written = 0;
for (const file of files) {
  const stat = fs.statSync(file);
  if (stat.size < minBytes) continue;
  const buf = fs.readFileSync(file);
  const gz = zlib.gzipSync(buf, { level: 8 });
  const br = zlib.brotliCompressSync(buf, {
    params: {
      [zlib.constants.BROTLI_PARAM_QUALITY]: 6,
      [zlib.constants.BROTLI_PARAM_SIZE_HINT]: buf.length,
    },
  });
  fs.writeFileSync(`${file}.gz`, gz);
  fs.writeFileSync(`${file}.br`, br);
  written += 1;
}

console.log(`[precompress] ${written} files → .br + .gz under dist/`);
