#!/usr/bin/env node
/**
 * speed-kit/build-deploy-bundle.mjs
 *
 * Assembles the exact file set that may be deployed, driven by the `deploy`
 * section of site.config.json. The deploy branch must contain nothing else —
 * no source, no secrets, no runtime data.
 *
 * Usage
 *   node speed-kit/build-deploy-bundle.mjs                  # write .deploy-bundle/
 *   node speed-kit/build-deploy-bundle.mjs --zip            # also write website.zip
 *   node speed-kit/build-deploy-bundle.mjs --verify-only    # fail if the bundle is unsafe
 *
 * Zero external dependencies: the ZIP container is written with zlib + a
 * hand-rolled CRC32, so this runs on a clean checkout with Node only.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import {
  createReporter,
  humanBytes,
  loadConfig,
  matchesGlob,
  paint,
  parseArgs,
  relativeToRoot,
  resolveFromRoot,
  walkDir,
} from './lib.mjs';

const args = parseArgs();
const reporter = createReporter('speed-kit deploy bundle');

/** Anything matching these is a hard stop — it must never reach a web server. */
const FORBIDDEN_PATTERNS = [
  { pattern: /(^|\/)\.env($|\.)/, reason: 'environment file' },
  { pattern: /(^|\/)node_modules(\/|$)/, reason: 'installed dependencies' },
  { pattern: /(^|\/)\.git(\/|$)/, reason: 'git metadata' },
  { pattern: /(^|\/)data(\/|$)/, reason: 'runtime database folder' },
  { pattern: /(^|\/)uploads(\/|$)/, reason: 'runtime upload folder' },
  { pattern: /\.sqlite$/, reason: 'SQLite database file' },
  { pattern: /\.pem$|\.key$|\.p12$/, reason: 'private key material' },
];

/* ==================================================================== *
 * Main
 * ==================================================================== */

function main() {
  const config = loadConfig();
  const deploy = config.deploy;
  if (!deploy || !Array.isArray(deploy.include) || deploy.include.length === 0) {
    reporter.fail('site.config.json defines deploy.include');
    return reporter.finish();
  }

  const bundleDir = resolveFromRoot(deploy.bundleDir || '.deploy-bundle');

  if (!args['verify-only']) {
    assemble(config, bundleDir);
  } else if (!fs.existsSync(bundleDir)) {
    reporter.fail('the deploy bundle exists', `${relativeToRoot(bundleDir)} — run without --verify-only first`);
    return reporter.finish();
  }

  verify(config, bundleDir);

  if (args.zip && !args['verify-only']) {
    writeArchive(config, bundleDir);
  }

  return reporter.finish();
}

/* ==================================================================== *
 * Assembly
 * ==================================================================== */

function assemble(config, bundleDir) {
  const deploy = config.deploy;
  reporter.section(`Assembling ${relativeToRoot(bundleDir)}`);

  fs.rmSync(bundleDir, { recursive: true, force: true });
  fs.mkdirSync(bundleDir, { recursive: true });

  let copied = 0;

  for (const rule of deploy.include) {
    const sourceAbs = resolveFromRoot(rule.from);
    if (!fs.existsSync(sourceAbs)) {
      reporter.fail('deploy source exists', `${rule.from} — run \`${config.build.command}\` first`);
      continue;
    }

    const targetAbs = path.join(bundleDir, rule.to || rule.from);
    const exclude = rule.exclude || [];

    if (fs.statSync(sourceAbs).isFile()) {
      fs.mkdirSync(path.dirname(targetAbs), { recursive: true });
      fs.copyFileSync(sourceAbs, targetAbs);
      copied += 1;
      reporter.pass('copied file', `${rule.from} -> ${relativeToRoot(targetAbs)}`);
      continue;
    }

    const files = walkDir(sourceAbs, (file) => {
      const relativeInsideSource = path.relative(sourceAbs, file).replace(/\\/g, '/');
      return !exclude.some((glob) => matchesGlob(relativeInsideSource, glob));
    });

    for (const file of files) {
      const relativeInsideSource = path.relative(sourceAbs, file);
      const destination = path.join(targetAbs, relativeInsideSource);
      fs.mkdirSync(path.dirname(destination), { recursive: true });
      fs.copyFileSync(file, destination);
      copied += 1;
    }
    reporter.pass('copied folder', `${rule.from} -> ${relativeToRoot(targetAbs)} (${files.length} files)`);
  }

  const totalBytes = walkDir(bundleDir).reduce((sum, file) => sum + fs.statSync(file).size, 0);
  reporter.info(`bundle holds ${copied} files, ${humanBytes(totalBytes)}`);
}

/* ==================================================================== *
 * Safety verification — this is what the deploy job gates on
 * ==================================================================== */

function verify(config, bundleDir) {
  reporter.section('Deploy bundle safety');

  const files = walkDir(bundleDir).map((file) => path.relative(bundleDir, file).replace(/\\/g, '/'));

  reporter.assert(files.length > 0, 'the bundle is not empty');

  let leaked = 0;
  for (const file of files) {
    for (const rule of FORBIDDEN_PATTERNS) {
      if (rule.pattern.test(file)) {
        leaked += 1;
        reporter.fail('no sensitive path is deployed', `${file} (${rule.reason})`);
      }
    }
  }
  if (leaked === 0) {
    reporter.pass('no environment files, databases, uploads or keys are in the bundle');
  }

  const serverEntry = config.build.serverEntry || 'dist/server.cjs';
  reporter.assert(files.includes(serverEntry), `the Passenger startup file is present (${serverEntry})`);

  reporter.assert(files.includes('index.html') || files.includes(`${config.build.outputDir}/index.html`), 'the built index.html is present');
  reporter.assert(files.includes('package.json'), 'package.json is present for dependency install');
  reporter.assert(files.includes('.htaccess'), '.htaccess is present so Apache rules apply');

  const hashedAssets = files.filter((file) => /\/assets\/.+-[A-Za-z0-9_-]{8,}\.(?:js|css)$/i.test(file));
  reporter.assert(hashedAssets.length > 0, 'content-hashed assets are present', `${hashedAssets.length} files`);

  const brotliSiblings = files.filter((file) => file.endsWith('.br'));
  reporter.assert(brotliSiblings.length > 0, 'precompressed .br siblings are shipped', `${brotliSiblings.length} files`);

  const sourceMaps = files.filter((file) => file.endsWith('.map'));
  reporter.assert(sourceMaps.length === 0, 'no source maps are published', sourceMaps.join(', '));

  const allowedTopLevel = new Set([
    ...new Set(
      (config.deploy.include || []).map((rule) => String(rule.to || rule.from).split('/')[0]),
    ),
  ]);
  const unexpected = [...new Set(files.map((file) => file.split('/')[0]))].filter(
    (top) => !allowedTopLevel.has(top),
  );
  reporter.assert(
    unexpected.length === 0,
    'the bundle contains nothing outside the declared deploy rules',
    unexpected.join(', '),
  );
}

/* ==================================================================== *
 * ZIP archive (STORE or DEFLATE, written by hand — no dependencies)
 * ==================================================================== */

const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let value = i;
    for (let bit = 0; bit < 8; bit += 1) {
      value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    }
    table[i] = value;
  }
  return table;
})();

function crc32(buffer) {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) {
    crc = CRC_TABLE[(crc ^ buffer[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/** Builds a minimal, spec-valid ZIP archive in memory. */
function createZipArchive(entries) {
  const chunks = [];
  const central = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuffer = Buffer.from(entry.name, 'utf8');
    const deflated = zlib.deflateRawSync(entry.data, { level: 9 });
    const useDeflate = deflated.length < entry.data.length;
    const payload = useDeflate ? deflated : entry.data;
    const method = useDeflate ? 8 : 0;
    const crc = crc32(entry.data);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6); // filenames are UTF-8
    local.writeUInt16LE(method, 8);
    local.writeUInt16LE(0, 10); // last mod time
    local.writeUInt16LE(0x21, 12); // 1980-01-01
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(payload.length, 18);
    local.writeUInt32LE(entry.data.length, 22);
    local.writeUInt16LE(nameBuffer.length, 26);
    local.writeUInt16LE(0, 28);

    chunks.push(local, nameBuffer, payload);
    central.push({
      nameBuffer,
      method,
      crc,
      compressedSize: payload.length,
      size: entry.data.length,
      offset,
    });
    offset += local.length + nameBuffer.length + payload.length;
  }

  const centralStart = offset;
  for (const entry of central) {
    const header = Buffer.alloc(46);
    header.writeUInt32LE(0x02014b50, 0);
    header.writeUInt16LE(20, 4);
    header.writeUInt16LE(20, 6);
    header.writeUInt16LE(0x0800, 8);
    header.writeUInt16LE(entry.method, 10);
    header.writeUInt16LE(0, 12);
    header.writeUInt16LE(0x21, 14);
    header.writeUInt32LE(entry.crc, 16);
    header.writeUInt32LE(entry.compressedSize, 20);
    header.writeUInt32LE(entry.size, 24);
    header.writeUInt16LE(entry.nameBuffer.length, 28);
    header.writeUInt16LE(0, 30);
    header.writeUInt16LE(0, 32);
    header.writeUInt16LE(0, 34);
    header.writeUInt16LE(0, 36);
    header.writeUInt32LE(0, 38);
    header.writeUInt32LE(entry.offset, 42);
    chunks.push(header, entry.nameBuffer);
    offset += header.length + entry.nameBuffer.length;
  }

  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(0, 4);
  end.writeUInt16LE(0, 6);
  end.writeUInt16LE(central.length, 8);
  end.writeUInt16LE(central.length, 10);
  end.writeUInt32LE(offset - centralStart, 12);
  end.writeUInt32LE(centralStart, 16);
  end.writeUInt16LE(0, 20);
  chunks.push(end);

  return Buffer.concat(chunks);
}

function writeArchive(config, bundleDir) {
  const deploy = config.deploy;
  reporter.section('ZIP archive for manual upload');

  const zipPath = resolveFromRoot(deploy.artifactZip || 'website.zip');
  const files = walkDir(bundleDir);

  const entries = files.map((file) => ({
    name: path.relative(bundleDir, file).replace(/\\/g, '/'),
    data: fs.readFileSync(file),
  }));

  const archive = createZipArchive(entries);
  fs.writeFileSync(zipPath, archive);

  reporter.pass('archive written', relativeToRoot(zipPath));
  reporter.info(`${entries.length} entries, ${humanBytes(archive.length)} on disk`);
  reporter.info('upload this file through hPanel -> File Manager -> Upload, then extract into public_html');
}

/* ==================================================================== *
 * CLI help
 * ==================================================================== */

function printHelp() {
  console.log(`${paint.bold('speed-kit deploy bundle')}

  node speed-kit/build-deploy-bundle.mjs                 write the deploy bundle (offline)
  node speed-kit/build-deploy-bundle.mjs --zip           also write website.zip
  node speed-kit/build-deploy-bundle.mjs --verify-only   re-check an existing bundle

The file set comes from the deploy section of site.config.json. Exits with code 1
when anything sensitive, unexpected or missing is found in the bundle.`);
  return true;
}

if (args.help) {
  printHelp();
  process.exitCode = 0;
} else {
  const passed = main();
  process.exitCode = passed ? 0 : 1;
}
