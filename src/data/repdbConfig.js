/**
 * RepDB Free Tier image configuration, attribution, async dataset loader,
 * index builder, and search/filter helpers (zero-build ES module).
 */

/**
 * Primary HTTPS base URL for RepDB's 512px flat `.webp` illustrations.
 * Served via GitHub Pages (Fastly CDN) directly from `RepDB/exercise-dataset@main`
 * with enforced HTTPS and `image/webp` content type.
 */
export const REPDB_IMAGE_BASE_URL = 'https://exercise-dataset.com/';

/**
 * Verified backup HTTPS base URL pointing directly to the same `main` branch
 * assets on GitHub Raw, usable as an `onError` image fallback.
 */
export const REPDB_IMAGE_FALLBACK_BASE_URL =
  'https://raw.githubusercontent.com/RepDB/exercise-dataset/main/';

/**
 * Required RepDB Free Tier attribution notice.
 */
export const REPDB_ATTRIBUTION = Object.freeze({
  text: 'Exercise data by RepDB (repdb.co)',
  url: 'https://repdb.co',
});

function buildImageUrl(baseUrl, relativePath) {
  if (!relativePath || typeof relativePath !== 'string') return null;
  const trimmed = relativePath.trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  const normalizedPath = trimmed.replace(/^\/+/, '');
  return `${normalizedBase}${normalizedPath}`;
}

/**
 * Resolves a RepDB relative image path (e.g. `images/flat/glute-bridge-peak.webp`)
 * to its primary public HTTPS URL.
 *
 * @param {string | undefined | null} relativePath
 * @returns {string | null}
 */
export function getRepDBImageUrl(relativePath) {
  return buildImageUrl(REPDB_IMAGE_BASE_URL, relativePath);
}

/**
 * Resolves a RepDB relative image path to its verified fallback public HTTPS URL.
 *
 * @param {string | undefined | null} relativePath
 * @returns {string | null}
 */
export function getRepDBFallbackImageUrl(relativePath) {
  return buildImageUrl(REPDB_IMAGE_FALLBACK_BASE_URL, relativePath);
}

/** @type {Promise<Array<Record<string, any>>> | null} */
let cachedExercisesPromise = null;

/**
 * Loads and caches all 708 English-only exercises from `./repdbExercises.json`.
 * Works both in browsers (via `fetch`) and in Node 22 test runs (via `node:fs/promises`).
 *
 * @returns {Promise<Array<Record<string, any>>>}
 */
export function loadRepDBExercises() {
  if (cachedExercisesPromise) {
    return cachedExercisesPromise;
  }

  const dataUrl = new URL('./repdbExercises.json', import.meta.url);

  const loader = (async () => {
    if (typeof window === 'undefined') {
      const { readFile } = await import('node:fs/promises');
      const text = await readFile(dataUrl, 'utf8');
      return JSON.parse(text);
    }

    const response = await fetch(dataUrl);
    if (!response.ok) {
      throw new Error(
        `Failed to load RepDB exercises (${response.status} ${response.statusText})`,
      );
    }
    return response.json();
  })();

  cachedExercisesPromise = loader.catch((err) => {
    cachedExercisesPromise = null;
    throw err;
  });

  return cachedExercisesPromise;
}

/**
 * Builds an O(1) `Map<string, exercise>` keyed by exercise `id`.
 *
 * @param {Array<Record<string, any>>} list
 * @returns {Map<string, Record<string, any>>}
 */
export function buildRepDBIndex(list) {
  const index = new Map();
  if (!Array.isArray(list)) return index;
  for (const exercise of list) {
    if (exercise && typeof exercise.id === 'string') {
      index.set(exercise.id, exercise);
    }
  }
  return index;
}

function normalizeTokenText(value) {
  if (!value) return '';
  const str = String(value).toLowerCase();
  return `${str} ${str.replaceAll('_', ' ')}`;
}

function buildSearchHaystack(exercise) {
  const parts = [
    exercise.id,
    exercise.name,
    exercise.bodyPart,
    exercise.category,
    exercise.difficulty,
    ...(Array.isArray(exercise.primaryMuscles) ? exercise.primaryMuscles : []),
    ...(Array.isArray(exercise.secondaryMuscles) ? exercise.secondaryMuscles : []),
    ...(Array.isArray(exercise.tags) ? exercise.tags : []),
    ...(Array.isArray(exercise.goals) ? exercise.goals : []),
    exercise.isBodyweight ? 'bodyweight' : '',
  ];
  return parts.map(normalizeTokenText).join(' ');
}

/**
 * Filters a list of RepDB exercises by search query, body part, difficulty,
 * category, and bodyweight-only toggle.
 *
 * @param {Array<Record<string, any>>} list
 * @param {{ query?: string, bodyPart?: string, difficulty?: string, category?: string, bodyweightOnly?: boolean }} [options]
 * @returns {Array<Record<string, any>>}
 */
export function filterRepDBExercises(
  list,
  {
    query = '',
    bodyPart = 'all',
    difficulty = 'all',
    category = 'all',
    bodyweightOnly = false,
  } = {},
) {
  if (!Array.isArray(list)) return [];

  const tokens = String(query ?? '')
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);

  const normalizedBodyPart =
    bodyPart && bodyPart !== 'all' ? String(bodyPart).toLowerCase() : null;
  const normalizedDifficulty =
    difficulty && difficulty !== 'all' ? String(difficulty).toLowerCase() : null;
  const normalizedCategory =
    category && category !== 'all' ? String(category).toLowerCase() : null;

  return list.filter((exercise) => {
    if (!exercise) return false;
    if (
      normalizedBodyPart &&
      String(exercise.bodyPart ?? '').toLowerCase() !== normalizedBodyPart
    ) {
      return false;
    }
    if (
      normalizedDifficulty &&
      String(exercise.difficulty ?? '').toLowerCase() !== normalizedDifficulty
    ) {
      return false;
    }
    if (
      normalizedCategory &&
      String(exercise.category ?? '').toLowerCase() !== normalizedCategory
    ) {
      return false;
    }
    if (bodyweightOnly && !exercise.isBodyweight) {
      return false;
    }
    if (tokens.length > 0) {
      const haystack = buildSearchHaystack(exercise);
      for (const token of tokens) {
        if (!haystack.includes(token)) {
          return false;
        }
      }
    }
    return true;
  });
}

/**
 * Extracts sorted unique filter values from a list of RepDB exercises.
 *
 * @param {Array<Record<string, any>>} list
 * @returns {{ bodyParts: string[], difficulties: string[], categories: string[] }}
 */
export function getRepDBFilterOptions(list) {
  const bodyParts = new Set();
  const difficulties = new Set();
  const categories = new Set();

  if (Array.isArray(list)) {
    for (const exercise of list) {
      if (!exercise) continue;
      if (exercise.bodyPart) bodyParts.add(String(exercise.bodyPart));
      if (exercise.difficulty) difficulties.add(String(exercise.difficulty));
      if (exercise.category) categories.add(String(exercise.category));
    }
  }

  return {
    bodyParts: [...bodyParts].sort((a, b) => a.localeCompare(b, 'en')),
    difficulties: [...difficulties].sort((a, b) => a.localeCompare(b, 'en')),
    categories: [...categories].sort((a, b) => a.localeCompare(b, 'en')),
  };
}
