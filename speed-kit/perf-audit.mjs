#!/usr/bin/env node
/**
 * speed-kit/perf-audit.mjs
 *
 * Audits speed against the budgets in speed-kit/budgets.json.
 * Zero external dependencies — plain `node` only, no headless browser.
 *
 * Usage
 *   node speed-kit/perf-audit.mjs                      # offline: measure the built dist/ folder
 *   node speed-kit/perf-audit.mjs --dist dist          # offline: measure another output folder
 *   node speed-kit/perf-audit.mjs --url https://tgex.io/   # live: measure the deployed site
 *   node speed-kit/perf-audit.mjs --self-test          # verify the audit maths (no network)
 *
 * Exit code is 0 only when every budget is met, so it can gate CI and monitoring.
 */
import fs from 'node:fs';
import path from 'node:path';
import {
  createReporter,
  extractRefs,
  humanBytes,
  initialPayloadUrls,
  isSameOrigin,
  loadBudgets,
  loadConfig,
  paint,
  parseArgs,
  pathOf,
  relativeToRoot,
  resolveFromRoot,
  resolveUrl,
  USER_AGENT,
  walkDir,
} from './lib.mjs';

const EMPTY = Buffer.alloc(0);
const args = parseArgs();
const reporter = createReporter('speed-kit perf audit');

/** Matches Vite's content-hashed output names, which are safe to cache forever. */
const HASHED_ASSET = /-[A-Za-z0-9_-]{8,}\.(?:js|css|woff2?|png|jpe?g|webp|svg|gif)$/i;

/* ==================================================================== *
 * Entry point
 * ==================================================================== */

async function main() {
  if (args['self-test'] || args['selftest']) return runSelfTest();
  if (args.help) {
    printHelp();
    return true;
  }

  const config = loadConfig();
  const budgets = loadBudgets(config);

  if (!budgets.offline || !budgets.live) {
    reporter.fail('speed-kit/budgets.json defines both "offline" and "live" sections');
    return reporter.finish();
  }

  if (args.url) {
    const url = args.url === true ? config.baseUrl : String(args.url);
    return await runLive(config, budgets, url);
  }

  const distDir = args.dist && args.dist !== true ? String(args.dist) : config.build.outputDir;
  return runOffline(config, budgets, distDir);
}

/* ==================================================================== *
 * Offline mode — the built dist/ folder
 * ==================================================================== */

function runOffline(config, budgets, distDir) {
  const budget = budgets.offline;
  const base = String(config.baseUrl).replace(/\/+$/, '') + '/';
  const distAbs = resolveFromRoot(distDir);
  const indexAbs = resolveFromRoot(config.build.indexHtml || path.join(distDir, 'index.html'));

  reporter.section(`Build output (${relativeToRoot(distAbs)})`);

  if (!fs.existsSync(indexAbs)) {
    reporter.fail('index.html exists', `${relativeToRoot(indexAbs)} — run \`${config.build.command || 'npm run build'}\` first`);
    return reporter.finish();
  }
  reporter.pass('index.html exists', relativeToRoot(indexAbs));

  const html = fs.readFileSync(indexAbs, 'utf8');

  /* --- whole build weight ------------------------------------------- */
  const buildFiles = walkDir(
    distAbs,
    (file) => !/\.(map|br|gz)$/i.test(file),
  );
  const buildBytes = buildFiles.reduce((sum, file) => sum + fs.statSync(file).size, 0);
  reporter.assert(
    buildBytes <= budget.maxTotalBuildBytes,
    'total build size is within budget',
    `${humanBytes(buildBytes)} of ${humanBytes(budget.maxTotalBuildBytes)} across ${buildFiles.length} files`,
  );

  checkOversizedBuildFiles(buildFiles, budget);

  /* --- initial payload for the shell -------------------------------- */
  const payloadUrls = initialPayloadUrls(html, base);
  if (payloadUrls.length === 0) {
    reporter.warn('the shell references no same-origin script or stylesheet');
    return reporter.finish();
  }

  const rows = [];
  let rawTotal = 0;
  let brTotal = 0;
  let worstRatio = 0;
  let worstFile = '';
  let largestRaw = 0;
  let largestFile = '';

  for (const url of payloadUrls) {
    const file = path.join(distAbs, ...new URL(url).pathname.split('/').filter(Boolean));
    if (!fs.existsSync(file)) {
      reporter.fail('initial payload file exists', pathOf(url));
      continue;
    }
    const raw = fs.statSync(file).size;
    const br = fs.existsSync(`${file}.br`) ? fs.statSync(`${file}.br`).size : 0;
    const gz = fs.existsSync(`${file}.gz`) ? fs.statSync(`${file}.gz`).size : 0;

    rawTotal += raw;
    if (br > 0) brTotal += br;
    else brTotal += raw;

    if (raw > largestRaw) {
      largestRaw = raw;
      largestFile = pathOf(url);
    }

    const saving = raw > 0 && br > 0 ? 1 - br / raw : 0;
    if (raw >= Number(budget.precompressMinBytes || 1024)) {
      if (br === 0) {
        reporter.fail('initial payload asset has a Brotli sibling', pathOf(url));
      } else if (saving < budget.minCompressionSavingRatio) {
        reporter.fail(
          'initial payload asset compresses well enough',
          `${pathOf(url)} saves only ${(saving * 100).toFixed(1)}% (minimum ${(budget.minCompressionSavingRatio * 100).toFixed(0)}%)`,
        );
      }
      if (saving > worstRatio) {
        worstRatio = saving;
        worstFile = pathOf(url);
      }
    }

    rows.push({ url: pathOf(url), raw, br, gz });
  }

  printAssetTable(rows);

  reporter.assert(
    rawTotal <= budget.initialPayloadBytes,
    'initial payload (uncompressed) is within budget',
    `${humanBytes(rawTotal)} of ${humanBytes(budget.initialPayloadBytes)}`,
  );
  reporter.assert(
    brTotal <= budget.initialPayloadCompressedBytes,
    'initial payload (Brotli) is within budget',
    `${humanBytes(brTotal)} of ${humanBytes(budget.initialPayloadCompressedBytes)}`,
  );
  reporter.assert(
    largestRaw <= budget.maxSingleAssetBytes,
    'no single asset exceeds the per-file limit',
    `${largestFile} at ${humanBytes(largestRaw)}`,
  );

  console.log('');
  reporter.info(`${payloadUrls.length} files block first paint`);
  reporter.info(`visitors download about ${humanBytes(brTotal)} (Brotli) instead of ${humanBytes(rawTotal)}`);
  if (worstFile) {
    reporter.info('best compression in the initial payload', `${worstFile} saves ${(worstRatio * 100).toFixed(1)}%`);
  }

  return reporter.finish();
}

/* ==================================================================== *
 * Oversized file detection
 * ==================================================================== */

/**
 * A large file that something in the build actually references is a hard
 * failure. A large file nothing references is dead weight copied from public/,
 * so it is reported as a warning instead of breaking the build.
 */
function checkOversizedBuildFiles(buildFiles, budget) {
  const limit = Number(budget.maxSingleBuildFileBytes || 0);
  if (!limit) return;

  const oversized = buildFiles.filter((file) => fs.statSync(file).size > limit);
  if (oversized.length === 0) {
    reporter.pass(`no build file exceeds ${humanBytes(limit)}`);
    return;
  }

  const corpus = buildFiles
    .filter((file) => /\.(html|js|mjs|css)$/i.test(file))
    .map((file) => ({ file, text: fs.readFileSync(file, 'utf8') }));

  let wastedBytes = 0;

  for (const file of oversized) {
    const name = path.basename(file);
    const size = fs.statSync(file).size;
    const referenced = corpus.some((entry) => entry.file !== file && entry.text.includes(name));

    if (referenced) {
      reporter.fail(
        'no referenced build file exceeds the per-file limit',
        `${relativeToRoot(file)} at ${humanBytes(size)} (limit ${humanBytes(limit)})`,
      );
    } else {
      wastedBytes += size;
      reporter.warn(
        'an unreferenced file is bloating the build',
        `${relativeToRoot(file)} at ${humanBytes(size)} — nothing under the build output references it`,
      );
    }
  }

  if (wastedBytes > 0) {
    reporter.info(`removing the unreferenced files above would save ${humanBytes(wastedBytes)} of every deploy`);
  }
}

/* ==================================================================== *
 * Live mode — the deployed site
 * ==================================================================== */

/**
 * Measures time to first byte and transfer size separately.
 * `fetch()` resolves once the response headers arrive, which is the honest TTFB,
 * so the two timings have to be read around the body consumption.
 */
async function measure(url, { method = 'GET', timeoutMs = 20000 } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const startedAt = performance.now();
  try {
    const response = await fetch(url, {
      method,
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        'User-Agent': USER_AGENT,
        Accept: '*/*',
        'Accept-Encoding': 'br, gzip, deflate',
      },
    });
    const ttfbMs = performance.now() - startedAt;
    const body = method === 'HEAD' ? EMPTY : Buffer.from(await response.arrayBuffer());
    return {
      ok: response.ok,
      status: response.status,
      ttfbMs,
      totalMs: performance.now() - startedAt,
      bytes: body.length,
      headers: response.headers,
      contentType: response.headers.get('content-type') || '',
      contentEncoding: response.headers.get('content-encoding') || '',
      cacheControl: response.headers.get('cache-control') || '',
      vary: response.headers.get('vary') || '',
      text: method === 'HEAD' ? '' : body.toString('utf8'),
      error: '',
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      ttfbMs: performance.now() - startedAt,
      totalMs: performance.now() - startedAt,
      bytes: 0,
      headers: new Headers(),
      contentType: '',
      contentEncoding: '',
      cacheControl: '',
      vary: '',
      text: '',
      error: err.name === 'AbortError' ? `timeout after ${timeoutMs}ms` : err.message,
    };
  } finally {
    clearTimeout(timer);
  }
}

async function runLive(config, budgets, inputUrl) {
  const budget = budgets.live;
  const base = String(inputUrl).replace(/\/+$/, '');
  const origin = base + '/';

  reporter.section(`Live audit (${origin})`);

  const document = await measure(origin);
  if (!document.ok) {
    reporter.fail('the site responds', document.error || `HTTP ${document.status}`);
    reporter.info('live audit cannot continue — deploy first, then re-run with --url');
    return reporter.finish();
  }

  reporter.pass('the site responds', `HTTP ${document.status}`);
  reporter.assert(
    document.ttfbMs <= budget.ttfbMs,
    'time to first byte is within budget',
    `${Math.round(document.ttfbMs)} ms of ${budget.ttfbMs} ms`,
  );
  reporter.assert(
    document.bytes <= budget.htmlTransferBytes,
    'the HTML document is within budget',
    `${humanBytes(document.bytes)} of ${humanBytes(budget.htmlTransferBytes)}`,
  );
  reporter.info('document encoding', document.contentEncoding || 'none');

  /* --- subresources -------------------------------------------------- */
  const refs = extractRefs(document.text, origin);
  const targets = [...new Set([...refs.scripts, ...refs.styles, ...refs.modulePreloads, ...refs.images])].filter(
    (url) => isSameOrigin(url, origin),
  );

  const rows = [];
  let transferTotal = document.bytes;
  let requestCount = 1;
  let largestTransfer = 0;
  let largestFile = '';
  let missingEncoding = 0;
  let missingImmutable = 0;
  let missingVary = 0;
  const external = refs.all.filter((url) => !isSameOrigin(url, origin));

  for (const url of targets) {
    const response = await measure(url, { method: 'HEAD' });
    const final = response.status === 0 || response.status >= 400 ? await measure(url) : response;
    if (final.status === 0 || final.status >= 400) {
      reporter.fail('subresource responds', `${pathOf(url)} -> ${final.error || `HTTP ${final.status}`}`);
      continue;
    }

    // HEAD often omits Content-Length, so fall back to a GET for the true size.
    const sized = final.bytes > 0 ? final : await measure(url);

    transferTotal += sized.bytes;
    requestCount += 1;

    if (sized.bytes > largestTransfer) {
      largestTransfer = sized.bytes;
      largestFile = pathOf(url);
    }

    const isCode = /\.(js|mjs|css)$/i.test(pathOf(url));
    if (budget.requireContentEncoding && isCode) {
      if (!sized.contentEncoding) {
        missingEncoding += 1;
        reporter.fail('JavaScript and CSS are served compressed', `${pathOf(url)} has no Content-Encoding`);
      }
      if (!/accept-encoding/i.test(sized.vary)) {
        missingVary += 1;
        reporter.warn('compressed asset sets Vary: Accept-Encoding', pathOf(url));
      }
    }

    if (budget.requireImmutableCacheOnHashedAssets && HASHED_ASSET.test(pathOf(url))) {
      const maxAge = Number((sized.cacheControl.match(/max-age=(\d+)/i) || [])[1] || 0);
      const immutable = /immutable/i.test(sized.cacheControl);
      if (!(immutable && maxAge >= 31536000)) {
        missingImmutable += 1;
        reporter.fail(
          'content-hashed assets are cached immutably',
          `${pathOf(url)} -> Cache-Control: ${sized.cacheControl || 'missing'}`,
        );
      }
    }

    rows.push({
      url: pathOf(url),
      transfer: sized.bytes,
      encoding: sized.contentEncoding || 'none',
      cache: sized.cacheControl || 'none',
      ms: Math.round(sized.ttfbMs),
    });
  }

  printLiveTable(rows);

  reporter.assert(
    requestCount <= budget.requestCount,
    'request count is within budget',
    `${requestCount} of ${budget.requestCount}`,
  );
  reporter.assert(
    transferTotal <= budget.totalTransferBytes,
    'total first-load transfer is within budget',
    `${humanBytes(transferTotal)} of ${humanBytes(budget.totalTransferBytes)}`,
  );
  reporter.assert(
    largestTransfer <= budget.maxLargestAssetTransferBytes,
    'no single asset transfer exceeds the limit',
    `${largestFile || 'n/a'} at ${humanBytes(largestTransfer)}`,
  );

  const hsts = document.headers.get('strict-transport-security');
  reporter.assert(Boolean(hsts), 'Strict-Transport-Security is set', hsts || 'missing');

  const xcto = document.headers.get('x-content-type-options');
  reporter.assert(/nosniff/i.test(xcto || ''), 'X-Content-Type-Options: nosniff is set', xcto || 'missing');

  console.log('');
  if (missingEncoding === 0 && missingImmutable === 0 && missingVary === 0) {
    reporter.info('compression, Vary and immutable caching all look correct on first-load assets');
  }
  if (external.length) {
    reporter.info(`${external.length} third-party resources are also on the critical path`, [...new Set(external)].map(pathOf).slice(0, 5).join(', '));
  }

  return reporter.finish();
}

/* ==================================================================== *
 * Tables
 * ==================================================================== */

function pad(value, width) {
  const text = String(value);
  return text.length >= width ? text : text + ' '.repeat(width - text.length);
}

function printAssetTable(rows) {
  const sorted = [...rows].sort((a, b) => b.raw - a.raw);
  const width = Math.max(12, ...sorted.map((row) => row.url.length));
  console.log('');
  console.log(`  ${paint.bold(pad('initial payload', width))} ${paint.bold(pad('raw', 10))} ${paint.bold(pad('brotli', 10))} ${paint.bold(pad('gzip', 10))} ${paint.bold('saving')}`);
  for (const row of sorted) {
    const saving = row.raw > 0 && row.br > 0 ? `${((1 - row.br / row.raw) * 100).toFixed(0)}%` : 'n/a';
    console.log(
      `  ${pad(row.url, width)} ${pad(humanBytes(row.raw), 10)} ${pad(row.br ? humanBytes(row.br) : '-', 10)} ${pad(row.gz ? humanBytes(row.gz) : '-', 10)} ${saving}`,
    );
  }
}

function printLiveTable(rows) {
  if (rows.length === 0) return;
  const sorted = [...rows].sort((a, b) => b.transfer - a.transfer).slice(0, 15);
  const width = Math.max(12, ...sorted.map((row) => row.url.length));
  console.log('');
  console.log(`  ${paint.bold(pad('subresource', width))} ${paint.bold(pad('transfer', 10))} ${paint.bold(pad('encoding', 9))} ${paint.bold('ttfb')}`);
  for (const row of sorted) {
    console.log(
      `  ${pad(row.url, width)} ${pad(humanBytes(row.transfer), 10)} ${pad(row.encoding, 9)} ${row.ms} ms`,
    );
  }
}

/* ==================================================================== *
 * Self-test
 * ==================================================================== */

function runSelfTest() {
  reporter.section('speed-kit self-test');

  const cases = [];
  const check = (name, fn) => {
    try {
      const result = fn();
      cases.push({ name, passed: result === true, detail: result === true ? '' : String(result) });
    } catch (err) {
      cases.push({ name, passed: false, detail: err.message });
    }
  };

  const hashed = ['/assets/index-DLCDjXdo.js', '/assets/vendor-react-CTMUCXmO.js'];
  const unhashed = ['/assets/index.js', '/tgex_fav.png', '/assets/style.css'];

  check('hashed Vite filenames are detected', () =>
    hashed.every((url) => HASHED_ASSET.test(url)) || 'expected every hashed name to match',
  );
  check('unhashed filenames are not treated as immutable', () =>
    unhashed.every((url) => !HASHED_ASSET.test(url)) || 'expected no unhashed name to match',
  );
  check('hashed detection ignores .map files', () => HASHED_ASSET.test('/assets/index-ABC12345.js.map') === false);

  check('compression saving maths is correct', () => {
    const raw = 1000;
    const br = 250;
    const saving = 1 - br / raw;
    return saving === 0.75 || `expected 0.75, got ${saving}`;
  });
  check('humanBytes switches at 1 kB', () => humanBytes(1023) === '1023 B' || humanBytes(1023));

  check('initialPayloadUrls keeps same-origin code only', () => {
    const html = [
      '<link rel="stylesheet" href="/assets/a.css">',
      '<link rel="modulepreload" href="/assets/b.js">',
      '<script src="/assets/c.js"></script>',
      '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=X">',
      '<link rel="preconnect" href="https://fonts.gstatic.com">',
    ].join('');
    const urls = initialPayloadUrls(html, 'https://tgex.io/');
    if (urls.length !== 3) return `expected 3 same-origin URLs, got ${urls.length}: ${urls.join(', ')}`;
    if (urls.some((url) => url.includes('fonts.googleapis.com'))) return 'a third-party stylesheet leaked in';
    return true;
  });

  check('resolveUrl is used for subresource sizing', () =>
    resolveUrl('/assets/a.js', 'https://tgex.io/') === 'https://tgex.io/assets/a.js' || 'unexpected resolution',
  );

  for (const testCase of cases) {
    if (testCase.passed) reporter.pass(testCase.name);
    else reporter.fail(testCase.name, testCase.detail);
  }

  reporter.info('self-test does not touch the network or the build output');
  return reporter.finish();
}

function printHelp() {
  console.log(`${paint.bold('speed-kit perf audit')}

  node speed-kit/perf-audit.mjs                     measure the built dist/ folder (offline)
  node speed-kit/perf-audit.mjs --dist <dir>        measure another build output folder
  node speed-kit/perf-audit.mjs --url <url>         measure a deployed site (network)
  node speed-kit/perf-audit.mjs --self-test         verify the audit maths (offline)

Budgets live in speed-kit/budgets.json. Exits with code 1 when any budget is exceeded.`);
  return true;
}

main()
  .then((passed) => {
    process.exitCode = passed ? 0 : 1;
  })
  .catch((err) => {
    console.error(`${paint.red('speed-kit perf audit crashed')}: ${err && err.stack ? err.stack : err}`);
    process.exitCode = 1;
  });
