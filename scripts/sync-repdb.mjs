#!/usr/bin/env node
/**
 * Syncs and transforms RepDB's canonical Free Tier `exercises.json`
 * into a compact, English-only JSON array at `src/data/repdbExercises.json`.
 *
 * Attribution: Exercise data by RepDB (https://repdb.co)
 * Source repo: https://github.com/RepDB/exercise-dataset
 *
 * Usage:
 *   node scripts/sync-repdb.mjs
 *   node scripts/sync-repdb.mjs --input /path/to/exercises.json
 */

import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const OUTPUT_PATH = resolve(__dirname, '../src/data/repdbExercises.json');

const SOURCE_URLS = [
  'https://exercise-dataset.com/exercises.json',
  'https://raw.githubusercontent.com/RepDB/exercise-dataset/main/exercises.json',
];

function parseInputArg(argv) {
  const idx = argv.indexOf('--input');
  if (idx !== -1 && argv[idx + 1]) {
    return resolve(process.cwd(), argv[idx + 1]);
  }
  return null;
}

async function fetchRawDataset(localInputPath) {
  if (localInputPath) {
    console.log(`Reading RepDB dataset from local file: ${localInputPath}`);
    return JSON.parse(readFileSync(localInputPath, 'utf8'));
  }

  for (const url of SOURCE_URLS) {
    try {
      console.log(`Fetching RepDB dataset from ${url}...`);
      const res = await fetch(url, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} ${res.statusText}`);
      }
      return await res.json();
    } catch (err) {
      console.warn(`Could not fetch from ${url}: ${err.message}`);
    }
  }

  console.log('Falling back to GitHub CLI (`gh api`)...');
  const raw = execFileSync(
    'gh',
    [
      'api',
      'repos/RepDB/exercise-dataset/contents/exercises.json',
      '-H',
      'Accept: application/vnd.github.raw',
    ],
    { encoding: 'utf8', maxBuffer: 25 * 1024 * 1024 },
  );
  return JSON.parse(raw);
}

function toStringArray(value) {
  if (!Array.isArray(value)) return [];
  return value.map((item) => String(item).trim()).filter(Boolean);
}

function pickFlatImage(images) {
  const flat = images?.flat;
  if (!flat || typeof flat !== 'object') return '';
  // Prefer `peak` (most recognizable exercise pose, matching exercise-dataset.com),
  // falling back to `main` (for static holds/stretches) and then `start`.
  const candidate = flat.peak ?? flat.main ?? flat.start ?? '';
  return String(candidate).replace(/^\/+/, '').trim();
}

function transformExercise(raw) {
  const image = pickFlatImage(raw.images);
  if (!image) {
    throw new Error(`Exercise "${raw.id}" is missing a flat WebP image path.`);
  }

  return {
    id: String(raw.id).trim(),
    name: String(raw.name_en ?? '').trim(),
    description: String(raw.description_en ?? '').trim(),
    category: String(raw.category ?? '').trim(),
    difficulty: String(raw.difficulty ?? '').trim(),
    bodyPart: String(raw.body_part ?? '').trim(),
    primaryMuscles: toStringArray(raw.primary_muscles),
    secondaryMuscles: toStringArray(raw.secondary_muscles),
    goals: toStringArray(raw.goals),
    tags: toStringArray(raw.tags),
    isBodyweight: Boolean(raw.is_bodyweight),
    isUnilateral: Boolean(raw.is_unilateral),
    instructions: toStringArray(raw.instructions_en),
    tips: toStringArray(raw.tips_en),
    image,
  };
}

async function main() {
  const localInputPath = parseInputArg(process.argv.slice(2));
  const payload = await fetchRawDataset(localInputPath);

  const rawList = Array.isArray(payload) ? payload : payload?.exercises;
  if (!Array.isArray(rawList) || rawList.length === 0) {
    throw new Error('Invalid RepDB payload: expected non-empty `exercises` array.');
  }

  const transformed = rawList.map(transformExercise);
  transformed.sort((a, b) => a.name.localeCompare(b.name, 'en'));

  // Validate uniqueness and image paths
  const seenIds = new Set();
  for (const ex of transformed) {
    if (!ex.id || !ex.name) {
      throw new Error(`Invalid exercise record: ${JSON.stringify(ex)}`);
    }
    if (seenIds.has(ex.id)) {
      throw new Error(`Duplicate exercise id: ${ex.id}`);
    }
    seenIds.add(ex.id);
    if (!ex.image.endsWith('.webp')) {
      throw new Error(`Unexpected non-webp image path for ${ex.id}: ${ex.image}`);
    }
  }

  mkdirSync(dirname(OUTPUT_PATH), { recursive: true });
  // Compact JSON keeps bundle size lean (English-only, no DE/ES strings)
  const serialized = JSON.stringify(transformed);
  writeFileSync(OUTPUT_PATH, `${serialized}\n`, 'utf8');

  const kb = (Buffer.byteLength(serialized, 'utf8') / 1024).toFixed(1);
  console.log(`Wrote ${transformed.length} exercises (${kb} KB) to ${OUTPUT_PATH}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
