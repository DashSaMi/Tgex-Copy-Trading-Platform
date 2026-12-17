#!/usr/bin/env node
/**
 * speed-kit/seo-check.mjs
 *
 * Checks the search settings, the sitemap, robots.txt and every link and resource
 * of the built site. Zero external dependencies — plain `node` only.
 *
 * Usage
 *   node speed-kit/seo-check.mjs                  # offline: audit the built dist/ folder
 *   node speed-kit/seo-check.mjs --dist dist      # offline: audit another output folder
 *   node speed-kit/seo-check.mjs --url https://tgex.io/   # live: audit the deployed site
 *   node speed-kit/seo-check.mjs --self-test      # verify the checker itself (no network)
 *
 * Exit code is 0 only when there are no failures, so it can gate CI and monitoring.
 */
import fs from 'node:fs';
import path from 'node:path';
import {
  createReporter,
  extractRefs,
  fetchResource,
  humanBytes,
  isSameOrigin,
  loadConfig,
  matchesGlob,
  paint,
  parseArgs,
  parseRobots,
  parseSitemap,
  pathOf,
  readHtmlLang,
  readJsonLdBlocks,
  readMeta,
  readTitle,
  relativeToRoot,
  resolveFromRoot,
  resolveUrl,
  walkDir,
  withoutHash,
} from './lib.mjs';

const TITLE_MAX = 70;
const TITLE_MIN = 10;
const DESCRIPTION_MIN = 50;
const DESCRIPTION_MAX = 165;
const DEFAULT_MAX_LINKS = 60;

const args = parseArgs();
const reporter = createReporter('speed-kit SEO check');

/* ==================================================================== *
 * Entry point
 * ==================================================================== */

async function main() {
  if (args['self-test'] || args['selftest']) {
    return runSelfTest();
  }
  if (args.help) {
    printHelp();
    return true;
  }

  const config = loadConfig();
  checkConfigShape(config);

  if (args.url) {
    const url = args.url === true ? config.baseUrl : String(args.url);
    return await runLive(config, url);
  }

  const distDir = args.dist && args.dist !== true ? String(args.dist) : config.build.outputDir;
  return runOffline(config, distDir);
}

/* ==================================================================== *
 * Shared: site.config.json sanity
 * ==================================================================== */

function checkConfigShape(config) {
  reporter.section('site.config.json');

  let baseOk = false;
  try {
    const base = new URL(config.baseUrl);
    baseOk = base.protocol === 'https:';
  } catch {
    baseOk = false;
  }
  reporter.assert(baseOk, 'baseUrl is a valid https URL', config.baseUrl);

  let host = '';
  try {
    host = new URL(config.baseUrl).host;
  } catch {
    host = '';
  }
  reporter.assert(host === config.domain, 'domain matches the baseUrl host', `${config.domain} vs ${host}`);

  const indexable = config.indexableRoutes || [];
  const nonIndexable = config.nonIndexableRoutes || [];

  reporter.assert(indexable.length > 0, 'indexableRoutes is not empty', `${indexable.length} routes`);

  const badPath = indexable.find((entry) => !String(entry.path || '').startsWith('/'));
  reporter.assert(!badPath, 'every indexable route starts with "/"', badPath ? badPath.path : '');

  const indexPaths = indexable.map((entry) => entry.path);
  const duplicates = indexPaths.filter((p, i) => indexPaths.indexOf(p) !== i);
  reporter.assert(duplicates.length === 0, 'indexable routes are unique', duplicates.join(', '));

  const overlap = nonIndexable.filter((p) => indexPaths.includes(p));
  reporter.assert(
    overlap.length === 0,
    'a route is never both indexable and non-indexable',
    overlap.join(', '),
  );
}

/* ==================================================================== *
 * Offline mode — the built dist/ folder
 * ==================================================================== */

function runOffline(config, distDir) {
  const base = String(config.baseUrl).replace(/\/+$/, '') + '/';
  const distAbs = resolveFromRoot(distDir);

  reporter.section(`Build output (${relativeToRoot(distAbs)})`);

  if (!fs.existsSync(distAbs)) {
    reporter.fail('build output folder exists', `${relativeToRoot(distAbs)} — run \`${config.build.command || 'npm run build'}\` first`);
    return reporter.finish();
  }
  reporter.pass('build output folder exists', relativeToRoot(distAbs));

  const indexPath = resolveFromRoot(config.build.indexHtml || path.join(distDir, 'index.html'));
  const serverPath = resolveFromRoot(config.build.serverEntry || path.join(distDir, 'server.cjs'));

  reporter.assert(fs.existsSync(indexPath), 'index.html was emitted', relativeToRoot(indexPath));
  reporter.assert(fs.existsSync(serverPath), 'server bundle was emitted', relativeToRoot(serverPath));

  if (!fs.existsSync(indexPath)) return reporter.finish();

  const html = fs.readFileSync(indexPath, 'utf8');

  checkDocumentHead(html);
  checkStructuredData(html);
  checkFavicon(html, distAbs, base);
  checkStaticReferences(html, distAbs, base);
  checkPrecompressedSiblings(config, distAbs);
  checkServerRoutes(serverPath);
  checkAiReadinessOffline(distAbs, html);

  console.log('');
  reporter.info('sitemap.xml and robots.txt are generated by the Node server at request time');
  reporter.info('run with --url https://tgex.online/ to validate the live sitemap and robots.txt');

  return reporter.finish();
}

function checkDocumentHead(html) {
  reporter.section('Document head (shell served to every route)');

  const title = readTitle(html);
  if (!title) {
    reporter.fail('a <title> is present');
  } else if (title.length > TITLE_MAX) {
    reporter.warn('title is longer than recommended', `${title.length} characters, target <= ${TITLE_MAX}`);
  } else {
    reporter.pass('title is present and within range', `${title.length} characters`);
  }

  const description = readMeta(html, 'name', 'description');
  if (!description) {
    reporter.fail('a meta description is present');
  } else if (description.length < DESCRIPTION_MIN || description.length > DESCRIPTION_MAX) {
    reporter.warn(
      'meta description length is outside the recommended range',
      `${description.length} characters, target ${DESCRIPTION_MIN}-${DESCRIPTION_MAX}`,
    );
  } else {
    reporter.pass('meta description is within range', `${description.length} characters`);
  }

  const robotsMeta = readMeta(html, 'name', 'robots');
  if (reporter.assert(Boolean(robotsMeta), 'a robots meta tag is present', robotsMeta)) {
    reporter.assert(/\bindex\b/i.test(robotsMeta), 'robots meta allows indexing');
    reporter.assert(!/\bnoindex\b/i.test(robotsMeta), 'robots meta does not block indexing');
  }

  reporter.assert(Boolean(readHtmlLang(html)), 'the html element declares a lang attribute', readHtmlLang(html));
  reporter.assert(Boolean(readMeta(html, 'name', 'viewport')), 'a viewport meta tag is present');

  const ogTitle = readMeta(html, 'property', 'og:title');
  const ogDescription = readMeta(html, 'property', 'og:description');
  const ogType = readMeta(html, 'property', 'og:type');
  const ogSiteName = readMeta(html, 'property', 'og:site_name');
  reporter.assert(Boolean(ogTitle), 'og:title is present');
  reporter.assert(Boolean(ogDescription), 'og:description is present');
  reporter.assert(Boolean(ogType), 'og:type is present', ogType);
  reporter.assert(Boolean(ogSiteName), 'og:site_name is present', ogSiteName);

  const twitterCard = readMeta(html, 'name', 'twitter:card');
  reporter.assert(Boolean(twitterCard), 'twitter:card is present', twitterCard);

  if (!readCanonicalLoose(html)) {
    reporter.info('no <link rel="canonical"> in the shell — it is written per route at runtime by seoService');
  }

  const ogImage = readMeta(html, 'property', 'og:image');
  if (!ogImage) {
    reporter.info('no og:image by design — pages ship without a social preview image');
  } else {
    reporter.pass('og:image is declared', ogImage);
  }
}

function readCanonicalLoose(html) {
  const match = html.match(/<link\b[^>]*\brel\s*=\s*["']canonical["'][^>]*>/i);
  return match ? match[0] : '';
}

function checkStructuredData(html) {
  reporter.section('Structured data');
  const blocks = readJsonLdBlocks(html);
  if (!reporter.assert(blocks.length > 0, 'at least one JSON-LD block is present')) return;

  blocks.forEach((block, index) => {
    try {
      const parsed = JSON.parse(block);
      const type = parsed && parsed['@type'] ? parsed['@type'] : 'unknown';
      reporter.pass(`JSON-LD block ${index + 1} parses`, String(type));
    } catch (err) {
      reporter.fail(`JSON-LD block ${index + 1} is valid JSON`, err.message);
    }
  });
}

function checkFavicon(html, distAbs, base) {
  reporter.section('Icons');
  const iconHref = (html.match(/<link\b[^>]*\brel\s*=\s*["'](?:icon|shortcut icon)["'][^>]*\bhref\s*=\s*["']([^"']+)["']/i) || [])[1];
  if (!iconHref) {
    reporter.warn('no favicon link is declared');
    return;
  }
  const resolved = resolveUrl(iconHref, base);
  if (!resolved) {
    reporter.fail('favicon href is a usable URL', iconHref);
    return;
  }
  if (isSameOrigin(resolved, base)) {
    const local = path.join(distAbs, ...new URL(resolved).pathname.split('/').filter(Boolean));
    reporter.assert(fs.existsSync(local), 'favicon file exists in the build output', iconHref);
  } else {
    reporter.pass('favicon points at an external URL', resolved);
  }
}

function checkStaticReferences(html, distAbs, base) {
  reporter.section('Referenced resources');
  const refs = extractRefs(html, base);
  const local = [...new Set([...refs.scripts, ...refs.styles, ...refs.modulePreloads, ...refs.images])].filter(
    (url) => isSameOrigin(url, base),
  );

  if (local.length === 0) {
    reporter.warn('no same-origin subresource is referenced by the shell');
    return;
  }

  let missing = 0;
  for (const url of local) {
    const file = path.join(distAbs, ...new URL(url).pathname.split('/').filter(Boolean));
    if (!fs.existsSync(file)) {
      missing += 1;
      reporter.fail('referenced file exists in the build output', `${pathOf(url)} -> ${relativeToRoot(file)}`);
    }
  }
  if (missing === 0) {
    reporter.pass(`all ${local.length} same-origin references resolve to files on disk`);
  }
}

function checkPrecompressedSiblings(config, distAbs) {
  reporter.section('Precompressed assets (Brotli + Gzip)');

  const minBytes = Number(
    (config.build && config.build.precompressMinBytes) || 1024,
  );
  const compressible = new Set(['.js', '.mjs', '.css', '.svg', '.json', '.html', '.xml', '.txt']);

  const files = walkDir(distAbs, (file) => compressible.has(path.extname(file)));
  const candidates = files.filter((file) => fs.statSync(file).size >= minBytes);

  if (candidates.length === 0) {
    reporter.warn('no compressible asset large enough to precompress was found');
    return;
  }

  let missingBr = 0;
  let missingGz = 0;
  for (const file of candidates) {
    if (!fs.existsSync(`${file}.br`)) {
      missingBr += 1;
      reporter.fail('Brotli sibling exists', `${relativeToRoot(file)}.br`);
    }
    if (!fs.existsSync(`${file}.gz`)) {
      missingGz += 1;
      reporter.fail('Gzip sibling exists', `${relativeToRoot(file)}.gz`);
    }
  }

  if (missingBr === 0 && missingGz === 0) {
    reporter.pass(`${candidates.length} compressible files all have .br and .gz siblings`);
  }
}

function checkServerRoutes(serverPath) {
  reporter.section('Dynamic SEO routes in the built server');
  if (!fs.existsSync(serverPath)) return;
  const bundle = fs.readFileSync(serverPath, 'utf8');
  reporter.assert(bundle.includes('/sitemap.xml'), 'the built server still serves /sitemap.xml');
  reporter.assert(bundle.includes('/robots.txt'), 'the built server still serves /robots.txt');
  reporter.assert(bundle.includes('/api/seo/public'), 'the built server still exposes /api/seo/public');
}

/* ==================================================================== *
 * AI readiness — can assistants find and describe the site?
 * ==================================================================== */

function jsonLdTypes(html) {
  const types = new Set();
  for (const block of readJsonLdBlocks(html)) {
    try {
      const parsed = JSON.parse(block);
      const nodes = Array.isArray(parsed) ? parsed : [parsed];
      for (const node of nodes) {
        if (node && node['@type']) {
          for (const t of Array.isArray(node['@type']) ? node['@type'] : [node['@type']]) types.add(t);
        }
      }
    } catch {
      /* JSON validity is reported separately by checkStructuredData */
    }
  }
  return types;
}

function checkAiReadinessOffline(distAbs, html) {
  reporter.section('AI readiness');

  const llms = path.join(distAbs, 'llms.txt');
  if (reporter.assert(fs.existsSync(llms), 'llms.txt is present in the build output', relativeToRoot(llms))) {
    const body = fs.readFileSync(llms, 'utf8');
    reporter.assert(body.trim().length > 0, 'llms.txt is not empty');
    reporter.assert(/^#\s/.test(body.trim()), 'llms.txt starts with a Markdown title');
  }

  const types = jsonLdTypes(html);
  reporter.assert(types.has('Organization'), 'JSON-LD describes the Organization', [...types].join(', ') || 'none');
  reporter.assert(
    types.has('WebSite') || types.has('WebApplication'),
    'JSON-LD describes the WebSite / WebApplication',
  );
  reporter.assert(Boolean(readMeta(html, 'property', 'og:image')), 'og:image is declared for AI/social previews');
}

async function checkAiReadinessLive(base) {
  reporter.section('AI readiness');

  const llms = await fetchResource(`${base}/llms.txt`);
  if (reporter.assert(llms.status === 200, 'llms.txt responds with 200', `HTTP ${llms.status}`)) {
    reporter.assert(llms.text.trim().length > 0, 'llms.txt has content');
  }

  const robots = await fetchResource(`${base}/robots.txt`);
  if (robots.status === 200) {
    const parsed = parseRobots(robots.text);
    const wanted = ['gptbot', 'oai-searchbot', 'claudebot', 'perplexitybot', 'google-extended'];
    const allowed = wanted.filter((agent) =>
      parsed.groups.some((group) => group.userAgent.toLowerCase() === agent && !group.disallow.includes('/')),
    );
    reporter.assert(allowed.length > 0, 'robots.txt explicitly allows AI crawlers', allowed.join(', ') || 'none found');
  }
}

/* ==================================================================== *
 * Live mode — the deployed site
 * ==================================================================== */

async function runLive(config, inputUrl) {
  const configured = String(config.baseUrl).replace(/\/+$/, '');
  const home = await discoverBase(inputUrl);
  const base = home.url;

  reporter.section('Reachability');
  const homeResponse = await fetchResource(base + '/');
  if (!homeResponse.ok) {
    reporter.fail(
      'the site responds',
      homeResponse.error || `HTTP ${homeResponse.status}`,
    );
    reporter.info('live checks cannot continue — deploy first, then re-run with --url');
    return reporter.finish();
  }
  reporter.pass('the site responds', `HTTP ${homeResponse.status} in ${Math.round(homeResponse.ms)} ms`);

  if (home.chain.length > 1) {
    reporter.info('redirect chain followed', home.chain.map((hop) => hop.replace(/^https?:\/\//, '')).join(' -> '));
  }

  await checkHttps(config, base, configured);
  await checkRobots(config, base);
  await checkSitemap(config, base);
  await checkRoutes(config, base);
  await checkSoftNotFound(base);
  await checkAiReadinessLive(base);
  await crawl(config, base, homeResponse.text);

  console.log('');
  reporter.info('speed budgets live in speed-kit/perf-audit.mjs — run: node speed-kit/perf-audit.mjs --url ' + base + '/');

  return reporter.finish();
}

/** Follows redirects so an http:// or apex-www URL still lands on the canonical base. */
async function discoverBase(inputUrl) {
  let current = inputUrl.replace(/\/+$/, '');
  const chain = [current];
  for (let hop = 0; hop < 5; hop += 1) {
    const response = await fetchResource(current + '/', { method: 'HEAD' });
    if (response.status >= 300 && response.status < 400 && response.location) {
      current = resolveUrl(response.location, current + '/').replace(/\/+$/, '');
      chain.push(current);
      continue;
    }
    break;
  }
  return { url: current, chain };
}

async function checkHttps(config, base, configured) {
  reporter.section('HTTPS');

  reporter.assert(base.startsWith('https://'), 'the canonical base uses https', base);

  if (configured && !base.startsWith(configured)) {
    reporter.warn('the checked URL differs from site.config.json baseUrl', `${base} vs ${configured}`);
  }

  let host = '';
  try {
    host = new URL(base).host;
  } catch {
    host = '';
  }

  const response = await fetchResource(`http://${host}/`, { method: 'HEAD' });
  if (response.status === 0) {
    reporter.warn('could not test the plain-http redirect', response.error || 'no response');
    return;
  }
  const redirects = response.status >= 300 && response.status < 400;
  reporter.assert(
    redirects && String(response.location).startsWith('https://'),
    'plain http requests redirect to https',
    `HTTP ${response.status} -> ${response.location || 'no Location header'}`,
  );
}

async function checkRobots(config, base) {
  reporter.section('robots.txt');
  const response = await fetchResource(base + '/robots.txt');
  if (!reporter.assert(response.status === 200, 'robots.txt responds with 200', `HTTP ${response.status}`)) return;

  const robots = parseRobots(response.text);
  reporter.assert(robots.groups.length > 0, 'at least one User-agent group is declared');

  const wildcard = robots.groups.find((group) => group.userAgent === '*');
  if (wildcard) {
    reporter.assert(!wildcard.disallow.includes('/'), 'the wildcard group does not block the whole site');
  }

  const expected = `${base}/sitemap.xml`;
  reporter.assert(
    robots.sitemaps.length > 0,
    'robots.txt advertises a sitemap',
    robots.sitemaps.join(', ') || 'none found',
  );
  reporter.assert(
    robots.sitemaps.some((entry) => entry.replace(/\/+$/, '') === expected),
    'the advertised sitemap matches the canonical URL',
    expected,
  );

  for (const route of config.nonIndexableRoutes || []) {
    const inSitemap = robots.sitemaps.some((entry) => entry.includes(route));
    if (inSitemap) reporter.warn('robots.txt lists a non-indexable route as a sitemap', route);
  }

  const blocked = (config.indexableRoutes || []).filter((entry) =>
    robots.groups.some((group) => group.disallow.includes(entry.path)),
  );
  reporter.assert(blocked.length === 0, 'no indexable route is disallowed', blocked.map((b) => b.path).join(', '));
}

async function checkSitemap(config, base) {
  reporter.section('sitemap.xml');
  const response = await fetchResource(base + '/sitemap.xml');
  if (!reporter.assert(response.status === 200, 'sitemap.xml responds with 200', `HTTP ${response.status}`)) return;

  const sitemap = parseSitemap(response.text);
  reporter.assert(sitemap.rootIsUrlset || sitemap.rootIsIndex, 'the sitemap has a <urlset> or <sitemapindex> root');
  reporter.assert(sitemap.entries.length > 0, 'the sitemap contains at least one URL', `${sitemap.entries.length} entries`);

  const locs = sitemap.entries.map((entry) => entry.loc).filter(Boolean);

  const badLoc = locs.find((loc) => !/^https:\/\//i.test(loc));
  reporter.assert(!badLoc, 'every <loc> is an absolute https URL', badLoc || '');
  reporter.assert(
    locs.every((loc) => isSameOrigin(loc, base)),
    'every <loc> is on the canonical origin',
  );

  const badLastmod = sitemap.entries.find((entry) => entry.lastmod && Number.isNaN(Date.parse(entry.lastmod)));
  reporter.assert(!badLastmod, 'every <lastmod> is a parseable date', badLastmod ? badLastmod.lastmod : '');

  const normalise = (url) => url.replace(/\/+$/, '') || '/';
  const declared = new Set((config.indexableRoutes || []).map((entry) => normalise(`${base}${entry.path}`)));
  const published = new Set(locs.map(normalise));

  const missing = [...declared].filter((url) => !published.has(url));
  reporter.assert(
    missing.length === 0,
    'every indexable route from site.config.json is in the sitemap',
    missing.length ? missing.map((u) => pathOf(u)).join(', ') : `${declared.size} routes`,
  );

  const extra = [...published].filter((url) => !declared.has(url) && !/^\/blog\//.test(new URL(url).pathname));
  if (extra.length) {
    reporter.info('sitemap contains URLs not listed in site.config.json', extra.map((u) => pathOf(u)).join(', '));
  }

  const leaked = (config.nonIndexableRoutes || []).filter((route) =>
    published.has(normalise(`${base}${route}`)),
  );
  reporter.assert(leaked.length === 0, 'no non-indexable route leaks into the sitemap', leaked.join(', '));
}

async function checkRoutes(config, base) {
  reporter.section('Indexable routes');
  for (const entry of config.indexableRoutes || []) {
    const url = `${base}${entry.path}`;
    const response = await fetchResource(url);
    if (response.status >= 200 && response.status < 300) {
      reporter.pass(`GET ${entry.path}`, `HTTP ${response.status}`);
    } else if (response.status >= 300 && response.status < 400) {
      reporter.warn(`GET ${entry.path} redirects`, `HTTP ${response.status} -> ${response.location}`);
    } else {
      reporter.fail(`GET ${entry.path} responds`, response.error || `HTTP ${response.status}`);
    }
  }
}

async function checkSoftNotFound(base) {
  reporter.section('404 handling');
  const probe = `${base}/__speed-kit-not-found-${Date.now().toString(36)}`;
  const response = await fetchResource(probe);

  if (response.status === 404 || response.status === 410) {
    reporter.pass('unknown URLs return a real 404 status', `HTTP ${response.status}`);
    reporter.assert(response.text.length > 0, 'the 404 response has a body');
    return;
  }

  if (response.status === 200) {
    reporter.fail(
      'unknown URLs return HTTP 200 instead of 404 (soft 404)',
      'search engines will index unlimited junk URLs — the SPA fallback must return 404 for unknown paths',
    );
    return;
  }

  reporter.warn('unexpected status for an unknown URL', response.error || `HTTP ${response.status}`);
}

async function crawl(config, base, homeHtml) {
  reporter.section('Links and resources');
  const maxLinks = Number(args['max-links'] || DEFAULT_MAX_LINKS);

  const internal = new Set();
  const external = new Set();

  const consider = (html) => {
    const refs = extractRefs(html, base);
    for (const url of [...refs.anchors, ...refs.scripts, ...refs.styles, ...refs.modulePreloads, ...refs.images]) {
      const clean = withoutHash(url);
      if (!clean) continue;
      if (isSameOrigin(clean, base)) internal.add(clean);
      else external.add(clean);
    }
  };

  consider(homeHtml);

  for (const entry of config.indexableRoutes || []) {
    const response = await fetchResource(`${base}${entry.path}`);
    if (response.text) consider(response.text);
  }

  const targets = [...internal].slice(0, maxLinks);
  let broken = 0;

  for (const url of targets) {
    const response = await fetchResource(url, { method: 'HEAD' });
    if (response.status >= 400 || response.status === 0) {
      // Some servers reject HEAD; retry with GET before declaring it broken.
      const retry = await fetchResource(url, { method: 'GET' });
      if (retry.status >= 400 || retry.status === 0) {
        broken += 1;
        reporter.fail('internal target responds', `${pathOf(url)} -> ${retry.error || `HTTP ${retry.status}`}`);
      }
    }
  }

  if (broken === 0) {
    reporter.pass(`all ${targets.length} same-origin targets respond`);
  }
  if (internal.size > maxLinks) {
    reporter.info(`checked the first ${maxLinks} of ${internal.size} same-origin targets`);
  }

  if (external.size) {
    reporter.info(
      `${external.size} external targets were found but not fetched`,
      'run node speed-kit/link-check.mjs for the full external broken-link check',
    );
  }

  reporter.info(
    'this crawl only sees the server-sent shell — TGEX renders its navigation in the browser,',
  );
  reporter.info('so the sitemap (validated above) remains the authoritative route list.');
}

/* ==================================================================== *
 * Self-test — proves the checker's own parsing works
 * ==================================================================== */

function runSelfTest() {
  reporter.section('speed-kit self-test');

  const cases = [];

  const check = (name, fn) => {
    try {
      const result = fn();
      if (result === true) cases.push({ name, passed: true });
      else cases.push({ name, passed: false, detail: String(result) });
    } catch (err) {
      cases.push({ name, passed: false, detail: err.message });
    }
  };

  check('resolveUrl keeps in-page links out of the crawl', () =>
    resolveUrl('#hero', 'https://tgex.io/') === '' || 'expected empty string',
  );
  check('resolveUrl keeps mailto out of the crawl', () =>
    resolveUrl('mailto:a@b.c', 'https://tgex.io/') === '' || 'expected empty string',
  );
  check('resolveUrl resolves a root-relative asset', () =>
    resolveUrl('/assets/x.js', 'https://tgex.io/') === 'https://tgex.io/assets/x.js' || 'unexpected result',
  );
  check('resolveUrl resolves a protocol-relative asset', () =>
    resolveUrl('//cdn.example.com/a.js', 'https://tgex.io/') === 'https://cdn.example.com/a.js' ||
    'unexpected result',
  );

  check('isSameOrigin accepts the canonical origin', () =>
    isSameOrigin('https://tgex.io/a', 'https://tgex.io/') === true || 'expected true',
  );
  check('isSameOrigin rejects a foreign origin', () =>
    isSameOrigin('https://fonts.googleapis.com/css', 'https://tgex.io/') === false || 'expected false',
  );

  const sampleHtml = [
    '<html lang="fa">',
    '<head>',
    '<title>Hello</title>',
    '<meta name="description" content="A description">',
    '<meta name="robots" content="index, follow">',
    '<meta property="og:title" content="OG">',
    '<link rel="stylesheet" href="/assets/a.css">',
    '<link rel="modulepreload" href="/assets/a.js">',
    '<script type="application/ld+json">{"@type":"WebPage"}</script>',
    '</head>',
    '<body><a href="/about">About</a><img src="/x.png"><a href="https://example.com">Out</a></body>',
    '</html>',
  ].join('\n');

  check('readTitle extracts the document title', () => readTitle(sampleHtml) === 'Hello' || 'unexpected title');
  check('readMeta reads a name-scoped meta tag', () =>
    readMeta(sampleHtml, 'name', 'robots') === 'index, follow' || 'unexpected robots meta',
  );
  check('readMeta reads a property-scoped meta tag', () =>
    readMeta(sampleHtml, 'property', 'og:title') === 'OG' || 'unexpected og:title',
  );
  check('readHtmlLang extracts the lang attribute', () => readHtmlLang(sampleHtml) === 'fa' || 'unexpected lang');

  const refs = extractRefs(sampleHtml, 'https://tgex.io/');
  check('extractRefs collects the stylesheet', () => refs.styles.includes('https://tgex.io/assets/a.css'));
  check('extractRefs collects the modulepreload', () =>
    refs.modulePreloads.includes('https://tgex.io/assets/a.js'),
  );
  check('extractRefs collects internal anchors', () => refs.anchors.includes('https://tgex.io/about'));
  check('extractRefs collects external anchors', () =>
    refs.anchors.includes('https://example.com/'),
  );
  check('extractRefs collects images', () => refs.images.includes('https://tgex.io/x.png'));
  check('extractRefs collects the JSON-LD block', () =>
    readJsonLdBlocks(sampleHtml).length === 1 || 'expected one JSON-LD block',
  );

  const sitemap = parseSitemap(
    '<?xml version="1.0"?><urlset><url><loc>https://tgex.io/</loc><lastmod>2026-01-02</lastmod></url></urlset>',
  );
  check('parseSitemap detects a urlset root', () => sitemap.rootIsUrlset === true || 'expected urlset');
  check('parseSitemap reads the loc', () => sitemap.entries[0].loc === 'https://tgex.io/' || 'unexpected loc');
  check('parseSitemap reads lastmod', () => sitemap.entries[0].lastmod === '2026-01-02' || 'unexpected lastmod');

  const robots = parseRobots('User-agent: *\nDisallow:\nAllow: /\n\nSitemap: https://tgex.io/sitemap.xml\n');
  check('parseRobots reads the group', () => robots.groups.length === 1 || 'expected one group');
  check('parseRobots reads the wildcard agent', () =>
    robots.groups[0] && robots.groups[0].userAgent === '*' ? true : 'unexpected agent',
  );
  check('parseRobots reads the sitemap', () =>
    robots.sitemaps[0] === 'https://tgex.io/sitemap.xml' ? true : 'unexpected sitemap',
  );

  check('matchesGlob handles ** patterns', () => matchesGlob('dist/a/b/c.js', '**/*.map') === false);
  check('matchesGlob matches a nested map file', () => matchesGlob('dist/a/b/c.js.map', '**/*.map') === true);
  check('matchesGlob matches a map file at the root of the folder', () =>
    matchesGlob('server.cjs.map', '**/*.map') === true || 'expected a root-level .map to match',
  );
  check('matchesGlob matches a nested map file directly', () =>
    matchesGlob('dist/assets/a.js.map', '**/*.map') === true || 'expected a nested .map to match',
  );

  check('humanBytes formats kilobytes', () => humanBytes(2048) === '2.0 kB' || humanBytes(2048));

  for (const testCase of cases) {
    if (testCase.passed) reporter.pass(testCase.name);
    else reporter.fail(testCase.name, testCase.detail);
  }

  reporter.info('self-test does not touch the network or the build output');
  return reporter.finish();
}

function printHelp() {
  console.log(`${paint.bold('speed-kit SEO check')}

  node speed-kit/seo-check.mjs                     audit the built dist/ folder (offline)
  node speed-kit/seo-check.mjs --dist <dir>        audit another build output folder
  node speed-kit/seo-check.mjs --url <url>         audit a deployed site (network)
  node speed-kit/seo-check.mjs --self-test         verify the checker itself (offline)
  node speed-kit/seo-check.mjs --max-links <n>     cap the internal link crawl (default ${DEFAULT_MAX_LINKS})

Exits with code 1 when any check fails.`);
  return true;
}

main()
  .then((passed) => {
    process.exitCode = passed ? 0 : 1;
  })
  .catch((err) => {
    console.error(`${paint.red('speed-kit SEO check crashed')}: ${err && err.stack ? err.stack : err}`);
    process.exitCode = 1;
  });
