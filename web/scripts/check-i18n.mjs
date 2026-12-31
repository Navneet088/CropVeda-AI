// Hindi dictionary checker. Run with: node web/scripts/check-i18n.mjs
// Flags duplicate keys across hi/*.js, placeholder mismatches, empty values and
// t('...') literals in web/src that have no Hindi entry yet.

import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const webRoot = path.resolve(here, '..');
const srcRoot = path.join(webRoot, 'src');
const hiDir = path.join(srcRoot, 'i18n', 'hi');

const KEY_LINE = /^\s{2}(?:'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)"|([A-Za-z_$][\w$]*))\s*:/;

function unescapeKey(raw) {
  return raw.replace(/\\(['"\\])/g, '$1');
}

function placeholders(text) {
  return [...String(text).matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();
}

async function collectDictionary() {
  const files = (await readdir(hiDir)).filter((name) => name.endsWith('.js')).sort();
  const owners = new Map();
  const dictionary = new Map();
  const errors = [];
  const warnings = [];

  for (const file of files) {
    const fullPath = path.join(hiDir, file);
    const source = (await readFile(fullPath, 'utf8')).replace(/\r\n/g, '\n');
    const seenInFile = new Map();
    for (const line of source.split('\n')) {
      const match = KEY_LINE.exec(line);
      if (!match) continue;
      const key = unescapeKey(match[1] ?? match[2] ?? match[3] ?? '');
      if (seenInFile.has(key)) {
        errors.push(`${file}: duplicate key inside file: ${JSON.stringify(key)} (lines ${seenInFile.get(key)} and current)`);
      }
      seenInFile.set(key, line);
      if (owners.has(key) && owners.get(key) !== file) {
        errors.push(`duplicate key ${JSON.stringify(key)} in ${file} (already in ${owners.get(key)})`);
      }
      owners.set(key, file);
    }

    const url = `${pathToFileURL(fullPath).href}?t=${Date.now()}-${file}`;
    const mod = await import(url);
    const entries = mod.default && typeof mod.default === 'object' ? mod.default : {};
    if (!Object.keys(entries).length) warnings.push(`${file}: dictionary is empty`);
    for (const [key, value] of Object.entries(entries)) {
      if (typeof value !== 'string') {
        errors.push(`${file}: value for ${JSON.stringify(key)} is not a string`);
        continue;
      }
      if (!value.trim()) errors.push(`${file}: empty Hindi value for ${JSON.stringify(key)}`);
      const sourceKeys = placeholders(key);
      const valueKeys = placeholders(value);
      const missing = sourceKeys.filter((name) => !valueKeys.includes(name));
      const extra = valueKeys.filter((name) => !sourceKeys.includes(name));
      if (missing.length || extra.length) {
        errors.push(
          `${file}: placeholder mismatch for ${JSON.stringify(key)}`
          + `${missing.length ? ` (missing ${missing.join(', ')})` : ''}`
          + `${extra.length ? ` (extra ${extra.join(', ')})` : ''}`,
        );
      }
      dictionary.set(key, value);
    }
  }
  return { dictionary, errors, warnings };
}

async function listSourceFiles(dir) {
  const result = [];
  const entries = await readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'i18n' || entry.name === 'styles') continue;
      result.push(...await listSourceFiles(fullPath));
    } else if (/\.(js|jsx)$/.test(entry.name) && !entry.name.endsWith('.test.js')) {
      result.push(fullPath);
    }
  }
  return result;
}

const CALL_PATTERN = /\bt\(\s*(['"])((?:\\.|(?!\1)[^\\\n])*)\1/g;

async function main() {
  const { dictionary, errors, warnings } = await collectDictionary();
  const files = await listSourceFiles(srcRoot);
  const missingByKey = new Map();
  let literalCalls = 0;

  for (const file of files) {
    const source = (await readFile(file, 'utf8')).replace(/\r\n/g, '\n');
    for (const match of source.matchAll(CALL_PATTERN)) {
      const raw = match[2];
      if (!raw || /^[a-z0-9-]+$/i.test(raw) && raw.length < 3) continue;
      const key = unescapeKey(raw);
      literalCalls += 1;
      if (dictionary.has(key)) continue;
      const relative = path.relative(webRoot, file).replace(/\\/g, '/');
      if (!missingByKey.has(key)) missingByKey.set(key, new Set());
      missingByKey.get(key).add(relative);
    }
  }

  for (const [key, where] of [...missingByKey.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    errors.push(`missing Hindi entry for t(${JSON.stringify(key)}) — used in ${[...where].join(', ')}`);
  }

  for (const warning of warnings) console.log(`warn  ${warning}`);
  if (errors.length) {
    for (const error of errors) console.log(`error ${error}`);
    console.log(`\n${errors.length} problem(s); ${dictionary.size} keys checked, ${literalCalls} literal t() calls scanned.`);
    process.exitCode = 1;
    return;
  }
  console.log(`i18n OK: ${dictionary.size} keys, ${literalCalls} literal t() calls across ${files.length} files.`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
