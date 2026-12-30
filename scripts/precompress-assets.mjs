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

const HERO_PRELOAD = '    <link rel="preload" as="image" type="image/avif" href="/neon-trading-dashboard-800-v3.avif" imagesrcset="/neon-trading-dashboard-480-v3.avif 480w, /neon-trading-dashboard-800-v3.avif 800w, /neon-trading-dashboard-1400-v3.avif 1400w" imagesizes="(min-width: 1280px) 750px, (min-width: 1000px) 56vw, (min-width: 640px) 650px, calc(100vw - 32px)" fetchpriority="high">';

// Route-specific HTML shell for `/`: preloads the above-the-fold hero artwork
// so the browser starts downloading it before React mounts. Other routes use
// the untouched index.html and do not pay for a hero image they never show.
const indexPath = path.join(root, 'index.html');
if (fs.existsSync(indexPath)) {
  const html = fs.readFileSync(indexPath, 'utf8');
  if (html.includes('</head>')) {
    fs.writeFileSync(path.join(root, 'index-home.html'), html.replace('</head>', `${HERO_PRELOAD}
</head>`));
  }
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
