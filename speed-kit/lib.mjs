/**
 * speed-kit/lib.mjs
 *
 * Shared helpers for the speed-kit tooling. Node-only (>= 22), zero external
 * dependencies, no build step — `node speed-kit/<tool>.mjs` is all that is needed
 * from a clean checkout.
 */
import fs from 'node:fs';
import path from 'node:path';

/* ------------------------------------------------------------------ *
 * Repository root + config loading
 * ------------------------------------------------------------------ */

/** Walk up from cwd until the folder holding site.config.json is found. */
function findRepoRoot() {
  let dir = path.resolve(process.cwd());
  for (let depth = 0; depth < 8; depth += 1) {
    if (fs.existsSync(path.join(dir, 'site.config.json'))) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return path.resolve(process.cwd());
}

export const REPO_ROOT = findRepoRoot();

export function resolveFromRoot(relative) {
  return path.isAbsolute(relative) ? relative : path.join(REPO_ROOT, relative);
}

export function readJson(relativeOrAbsolute) {
  const abs = resolveFromRoot(relativeOrAbsolute);
  if (!fs.existsSync(abs)) throw new Error(`File not found: ${abs}`);
  try {
    return JSON.parse(fs.readFileSync(abs, 'utf8'));
  } catch (err) {
    throw new Error(`Invalid JSON in ${abs}: ${err.message}`);
  }
}

export function loadConfig() {
  const config = readJson('site.config.json');
  if (!config.baseUrl) throw new Error('site.config.json is missing "baseUrl"');
  if (!config.domain) throw new Error('site.config.json is missing "domain"');
  return config;
}

export function loadBudgets(config) {
  return readJson((config && config.budgets) || 'speed-kit/budgets.json');
}

/** Normalises baseUrl so it always ends with exactly one slash. */
export function baseUrlOf(config) {
  return String(config.baseUrl).replace(/\/+$/, '') + '/';
}

/* ------------------------------------------------------------------ *
 * CLI argument parsing (no dependency on any arg library)
 * ------------------------------------------------------------------ */

export function parseArgs(argv = process.argv.slice(2)) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token.startsWith('--')) {
      args._.push(token);
      continue;
    }
    const eq = token.indexOf('=');
    if (eq !== -1) {
      args[token.slice(2, eq)] = token.slice(eq + 1);
      continue;
    }
    const key = token.slice(2);
    const next = argv[i + 1];
    if (next && !next.startsWith('--')) {
      args[key] = next;
      i += 1;
    } else {
      args[key] = true;
    }
  }
  return args;
}

/* ------------------------------------------------------------------ *
 * Console reporting
 * ------------------------------------------------------------------ */

const COLOR_ENABLED = Boolean(process.stdout.isTTY) && !process.env.NO_COLOR;

function wrap(code) {
  return (value) => (COLOR_ENABLED ? `\u001b[${code}m${value}\u001b[0m` : String(value));
}

export const paint = {
  bold: wrap('1'),
  dim: wrap('2'),
  red: wrap('31'),
  green: wrap('32'),
  yellow: wrap('33'),
  cyan: wrap('36'),
};

export function createReporter(title) {
  const failures = [];
  const warnings = [];
  let checks = 0;
  let currentSection = '';

  return {
    title,

    section(name) {
      currentSection = name;
      console.log(`\n${paint.bold(name)}`);
    },

    pass(message, detail) {
      checks += 1;
      console.log(`  ${paint.green('PASS')} ${message}${detail ? paint.dim(` (${detail})`) : ''}`);
    },

    warn(message, detail) {
      warnings.push(message);
      console.log(`  ${paint.yellow('WARN')} ${message}${detail ? paint.dim(` (${detail})`) : ''}`);
    },

    fail(message, detail) {
      failures.push(`${currentSection ? `${currentSection}: ` : ''}${message}`);
      console.log(`  ${paint.red('FAIL')} ${message}${detail ? paint.dim(` (${detail})`) : ''}`);
    },

    info(message, detail) {
      console.log(`  ${paint.dim('----')} ${message}${detail ? paint.dim(` (${detail})`) : ''}`);
    },

    /** Convenience: assert(condition, message, detail) */
    assert(condition, message, detail) {
      if (condition) this.pass(message, detail);
      else this.fail(message, detail);
      return Boolean(condition);
    },

    totals() {
      return { checks, warnings: warnings.length, failures: failures.length };
    },

    finish() {
      const { checks: total, warnings: warnCount, failures: failCount } = this.totals();
      const verdict = failCount === 0 ? paint.green('PASS') : paint.red('FAIL');
      console.log('');
      console.log(
        `${paint.bold(title)}: ${verdict} — ${total} checks, ${warnCount} warnings, ${failCount} failures`,
      );
      return failCount === 0;
    },
  };
}

/* ------------------------------------------------------------------ *
 * Filesystem helpers
 * ------------------------------------------------------------------ */

export function walkDir(dir, filter = () => true) {
  const abs = resolveFromRoot(dir);
  const out = [];
  if (!fs.existsSync(abs)) return out;
  for (const entry of fs.readdirSync(abs, { withFileTypes: true })) {
    const full = path.join(abs, entry.name);
    if (entry.isDirectory()) out.push(...walkDir(full, filter));
    else if (filter(full)) out.push(full);
  }
  return out;
}

export function humanBytes(bytes) {
  if (!Number.isFinite(bytes)) return 'n/a';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} kB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

/** Turns an origin-absolute URL path (/assets/x.js) into a path under a local dir. */
export function urlPathToLocal(baseDir, urlPath) {
  const clean = decodeURIComponent(String(urlPath).split('?')[0].split('#')[0]);
  return path.join(resolveFromRoot(baseDir), ...clean.split('/').filter(Boolean));
}

/* ------------------------------------------------------------------ *
 * URL helpers
 * ------------------------------------------------------------------ */

/** Resolves a raw HTML attribute value against a base URL. Returns '' for non-navigable schemes. */
export function resolveUrl(raw, base) {
  const value = String(raw == null ? '' : raw).trim();
  if (!value) return '';
  if (/^(?:data:|blob:|javascript:|mailto:|tel:|sms:|#)/i.test(value)) return '';
  try {
    return new URL(value, base).toString();
  } catch {
    return '';
  }
}

export function isSameOrigin(candidate, base) {
  try {
    return new URL(candidate).origin === new URL(base).origin;
  } catch {
    return false;
  }
}

export function withoutHash(url) {
  try {
    const parsed = new URL(url);
    parsed.hash = '';
    return parsed.toString();
  } catch {
    return url;
  }
}

export function pathOf(url) {
  try {
    return new URL(url).pathname;
  } catch {
    return url;
  }
}

/* ------------------------------------------------------------------ *
 * Minimal HTML inspection (regex based — the documents here are machine generated)
 * ------------------------------------------------------------------ */

export function readMeta(html, attrName, attrValue) {
  const re = new RegExp(
    `<meta\\b[^>]*\\b${attrName}\\s*=\\s*["']${escapeRegExp(attrValue)}["'][^>]*>`,
    'i',
  );
  const tag = html.match(re);
  if (!tag) return '';
  const content = tag[0].match(/\bcontent\s*=\s*["']([^"']*)["']/i);
  return content ? content[1] : '';
}

export function readTitle(html) {
  const match = html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  return match ? decodeEntities(match[1]).trim() : '';
}

export function readHtmlLang(html) {
  const match = html.match(/<html\b[^>]*\blang\s*=\s*["']([^"']+)["']/i);
  return match ? match[1] : '';
}

export function readCanonical(html) {
  const match = html.match(/<link\b[^>]*\brel\s*=\s*["']canonical["'][^>]*>/i);
  if (!match) return '';
  const href = match[0].match(/\bhref\s*=\s*["']([^"']+)["']/i);
  return href ? href[1] : '';
}

export function readJsonLdBlocks(html) {
  const blocks = [];
  for (const match of html.matchAll(
    /<script\b[^>]*\btype\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi,
  )) {
    blocks.push(match[1]);
  }
  return blocks;
}

/**
 * Collects every reference the browser would need to render the document.
 * External origins are kept in the result so callers can decide what to do.
 */
export function extractRefs(html, base) {
  const result = {
    scripts: [],
    styles: [],
    modulePreloads: [],
    images: [],
    anchors: [],
    preconnects: [],
    all: [],
  };

  const add = (bucket, raw) => {
    const url = resolveUrl(raw, base);
    if (!url) return;
    bucket.push(url);
    result.all.push(url);
  };

  for (const match of html.matchAll(/<script\b[^>]*\bsrc\s*=\s*["']([^"']+)["'][^>]*>/gi)) {
    add(result.scripts, match[1]);
  }

  for (const match of html.matchAll(/<link\b[^>]*>/gi)) {
    const tag = match[0];
    const rel = (tag.match(/\brel\s*=\s*["']([^"']+)["']/i) || [])[1] || '';
    const href = (tag.match(/\bhref\s*=\s*["']([^"']+)["']/i) || [])[1];
    if (!href) continue;
    const rels = rel.toLowerCase().split(/\s+/);
    if (rels.includes('stylesheet')) add(result.styles, href);
    else if (rels.includes('modulepreload')) add(result.modulePreloads, href);
    // rel="preload as=style" points at the same file as the stylesheet, so it is
    // deliberately not counted twice in the payload totals.
    else if (rels.includes('preconnect') || rels.includes('dns-prefetch')) add(result.preconnects, href);
  }

  for (const match of html.matchAll(/<img\b[^>]*>/gi)) {
    const tag = match[0];
    const src = (tag.match(/\bsrc\s*=\s*["']([^"']+)["']/i) || [])[1];
    if (src) add(result.images, src);
    const srcset = (tag.match(/\bsrcset\s*=\s*["']([^"']+)["']/i) || [])[1];
    if (srcset) {
      for (const candidate of srcset.split(',')) {
        const url = candidate.trim().split(/\s+/)[0];
        if (url) add(result.images, url);
      }
    }
  }

  for (const match of html.matchAll(/<a\b[^>]*\bhref\s*=\s*["']([^"']+)["'][^>]*>/gi)) {
    add(result.anchors, match[1]);
  }

  return result;
}

/** Same-origin scripts + styles + modulepreloads — what actually blocks first paint. */
export function initialPayloadUrls(html, base) {
  const refs = extractRefs(html, base);
  return [...new Set([...refs.scripts, ...refs.styles, ...refs.modulePreloads])].filter((url) =>
    isSameOrigin(url, base),
  );
}

/* ------------------------------------------------------------------ *
 * Sitemap / robots parsing
 * ------------------------------------------------------------------ */

export function parseSitemap(xml) {
  const rootIsUrlset = /<urlset\b/i.test(xml);
  const rootIsIndex = /<sitemapindex\b/i.test(xml);
  const entries = [];
  for (const match of xml.matchAll(/<url>([\s\S]*?)<\/url>/gi)) {
    const block = match[1];
    const loc = (block.match(/<loc>\s*([\s\S]*?)\s*<\/loc>/i) || [])[1];
    const lastmod = (block.match(/<lastmod>\s*([\s\S]*?)\s*<\/lastmod>/i) || [])[1];
    const changefreq = (block.match(/<changefreq>\s*([\s\S]*?)\s*<\/changefreq>/i) || [])[1];
    const priority = (block.match(/<priority>\s*([\s\S]*?)\s*<\/priority>/i) || [])[1];
    entries.push({
      loc: loc ? decodeEntities(loc.trim()) : '',
      lastmod: lastmod ? lastmod.trim() : '',
      changefreq: changefreq ? changefreq.trim() : '',
      priority: priority ? priority.trim() : '',
    });
  }
  return { rootIsUrlset, rootIsIndex, entries };
}

export function parseRobots(txt) {
  const groups = [];
  let current = null;
  const sitemaps = [];
  for (const rawLine of txt.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, '').trim();
    if (!line) continue;
    const sep = line.indexOf(':');
    if (sep === -1) continue;
    const field = line.slice(0, sep).trim().toLowerCase();
    const value = line.slice(sep + 1).trim();
    if (field === 'sitemap') {
      sitemaps.push(value);
      continue;
    }
    if (field === 'user-agent') {
      current = { userAgent: value, allow: [], disallow: [], crawlDelay: '' };
      groups.push(current);
      continue;
    }
    if (!current) continue;
    if (field === 'allow') current.allow.push(value);
    else if (field === 'disallow') current.disallow.push(value);
    else if (field === 'crawl-delay') current.crawlDelay = value;
  }
  return { groups, sitemaps };
}

/* ------------------------------------------------------------------ *
 * Network
 * ------------------------------------------------------------------ */

export const USER_AGENT =
  'tgex-speed-kit/1.0 (+https://tgex.io; dependency-free Node audit tool)';

/**
 * Fetch that reports real transfer bytes and timing.
 *
 * Node's undici only transparently decompresses when it added the
 * Accept-Encoding header itself. We set it explicitly so the byte count we
 * measure is the on-the-wire size, which is what a visitor actually downloads.
 */
export async function fetchResource(url, options = {}) {
  const { method = 'GET', timeoutMs = 20000, acceptEncoding = 'br, gzip, deflate', headers = {} } =
    options;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const startedAt = performance.now();
  try {
    const response = await fetch(url, {
      method,
      redirect: 'manual',
      signal: controller.signal,
      headers: { 'User-Agent': USER_AGENT, Accept: '*/*', 'Accept-Encoding': acceptEncoding, ...headers },
    });
    const isRedirect = response.status >= 300 && response.status < 400;
    const wantsBody = method !== 'HEAD' && !isRedirect;
    const body = wantsBody ? Buffer.from(await response.arrayBuffer()) : Buffer.alloc(0);
    return {
      ok: response.ok,
      status: response.status,
      location: response.headers.get('location') || '',
      headers: response.headers,
      contentType: response.headers.get('content-type') || '',
      contentEncoding: response.headers.get('content-encoding') || '',
      cacheControl: response.headers.get('cache-control') || '',
      bytes: body.length,
      ms: performance.now() - startedAt,
      body,
      text: wantsBody ? body.toString('utf8') : '',
      error: '',
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      location: '',
      headers: new Headers(),
      contentType: '',
      contentEncoding: '',
      cacheControl: '',
      bytes: 0,
      ms: performance.now() - startedAt,
      body: null,
      text: '',
      error: err.name === 'AbortError' ? `timeout after ${timeoutMs}ms` : err.message,
    };
  } finally {
    clearTimeout(timer);
  }
}

/* ------------------------------------------------------------------ *
 * Misc
 * ------------------------------------------------------------------ */

export function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function decodeEntities(value) {
  return String(value)
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&');
}

/**
 * Small glob matcher supporting * and ** — enough for the deploy include/exclude rules.
 * A leading `**​/` matches zero or more directories, so `**​/*.map` also matches a
 * root-level `server.cjs.map`.
 */
export function matchesGlob(relativePath, pattern) {
  const normalised = String(relativePath).replace(/\\/g, '/');
  const source = String(pattern).replace(/\\/g, '/');
  let regexSource = '';

  for (let i = 0; i < source.length; i += 1) {
    const char = source[i];
    if (char === '*') {
      if (source[i + 1] === '*') {
        if (source[i + 2] === '/') {
          regexSource += '(?:.*/)?';
          i += 2;
        } else {
          regexSource += '.*';
          i += 1;
        }
      } else {
        regexSource += '[^/]*';
      }
      continue;
    }
    regexSource += /[.+^${}()|[\]\\?]/.test(char) ? `\\${char}` : char;
  }

  return new RegExp(`^${regexSource}$`).test(normalised);
}

export function relativeToRoot(absPath) {
  return path.relative(REPO_ROOT, absPath).replace(/\\/g, '/');
}
