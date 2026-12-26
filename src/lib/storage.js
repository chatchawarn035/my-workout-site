import { DAY_IDS, createDefaultWeeklyPlan, getLocalDateKey } from '../data/defaultPlan.js';

export const STORAGE_KEYS = {
  plan: 'my-workout-studio:plan',
  completions: 'my-workout-studio:completions',
  settings: 'my-workout-studio:settings',
  theme: 'my-workout-theme',
};

const VALID_DAY_TYPES = new Set(['strength', 'cardio', 'recovery', 'rest']);
const VALID_THEMES = new Set(['light', 'dark', 'system']);
const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Returns default user settings for theme and workout timer cues.
 */
export function defaultSettings() {
  return {
    theme: 'system',
    cues: {
      soundEnabled: true,
      voiceEnabled: true,
      wakeLockEnabled: true,
    },
  };
}

function getStorage(storage) {
  if (storage) return storage;
  try {
    return typeof globalThis !== 'undefined' ? globalThis.localStorage ?? null : null;
  } catch {
    return null;
  }
}

function safeGetItem(storage, key) {
  const store = getStorage(storage);
  if (!store || typeof store.getItem !== 'function') return null;
  try {
    return store.getItem(key);
  } catch {
    return null;
  }
}

function safeSetItem(storage, key, value) {
  const store = getStorage(storage);
  if (!store || typeof store.setItem !== 'function') return false;
  try {
    store.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

function safeRemoveItem(storage, key) {
  const store = getStorage(storage);
  if (!store || typeof store.removeItem !== 'function') return false;
  try {
    store.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

function normalizeSettings(raw) {
  const base = defaultSettings();
  if (!raw || typeof raw !== 'object') return base;
  return {
    theme: VALID_THEMES.has(raw.theme) ? raw.theme : base.theme,
    cues: {
      soundEnabled:
        typeof raw.cues?.soundEnabled === 'boolean'
          ? raw.cues.soundEnabled
          : base.cues.soundEnabled,
      voiceEnabled:
        typeof raw.cues?.voiceEnabled === 'boolean'
          ? raw.cues.voiceEnabled
          : base.cues.voiceEnabled,
      wakeLockEnabled:
        typeof raw.cues?.wakeLockEnabled === 'boolean'
          ? raw.cues.wakeLockEnabled
          : base.cues.wakeLockEnabled,
    },
  };
}

function validatePlanStructure(plan) {
  if (!plan || typeof plan !== 'object' || Array.isArray(plan)) {
    return { ok: false, error: 'Plan must be an object.' };
  }
  if (!plan.days || typeof plan.days !== 'object' || Array.isArray(plan.days)) {
    return { ok: false, error: 'Plan is missing a valid days map.' };
  }

  for (const dayId of DAY_IDS) {
    const day = plan.days[dayId];
    if (!day || typeof day !== 'object' || Array.isArray(day)) {
      return { ok: false, error: `Plan is missing day "${dayId}".` };
    }
    if (typeof day.title !== 'string') {
      return { ok: false, error: `Day "${dayId}" is missing a string title.` };
    }
    if (!VALID_DAY_TYPES.has(day.type)) {
      return { ok: false, error: `Day "${dayId}" has invalid type "${day.type}".` };
    }
    if (!Array.isArray(day.exercises)) {
      return { ok: false, error: `Day "${dayId}" must have an exercises array.` };
    }
    if (day.warmupItems !== undefined && !Array.isArray(day.warmupItems)) {
      return { ok: false, error: `Day "${dayId}" warmupItems must be an array.` };
    }
    if (day.cooldownItems !== undefined && !Array.isArray(day.cooldownItems)) {
      return { ok: false, error: `Day "${dayId}" cooldownItems must be an array.` };
    }
  }

  return { ok: true };
}

function validateCompletionsArray(completions) {
  if (!Array.isArray(completions)) {
    return { ok: false, error: 'Completions must be an array.' };
  }
  for (let i = 0; i < completions.length; i += 1) {
    const entry = completions[i];
    if (!entry || typeof entry !== 'object') {
      return { ok: false, error: `Completion at index ${i} must be an object.` };
    }
    if (typeof entry.dateKey !== 'string' || !DATE_KEY_RE.test(entry.dateKey)) {
      return { ok: false, error: `Completion at index ${i} has invalid dateKey.` };
    }
    if (!DAY_IDS.includes(entry.dayId)) {
      return { ok: false, error: `Completion at index ${i} has invalid dayId.` };
    }
  }
  return { ok: true };
}

/**
 * Loads `{ plan, completions, settings }` from localStorage with safe fallbacks.
 */
export function loadAppState(storage = globalThis.localStorage) {
  let plan = createDefaultWeeklyPlan();
  const rawPlan = safeGetItem(storage, STORAGE_KEYS.plan);
  if (rawPlan) {
    try {
      const parsed = JSON.parse(rawPlan);
      if (validatePlanStructure(parsed).ok) {
        plan = parsed;
      }
    } catch {
      // Fall back to default plan
    }
  }

  let completions = [];
  const rawCompletions = safeGetItem(storage, STORAGE_KEYS.completions);
  if (rawCompletions) {
    try {
      const parsed = JSON.parse(rawCompletions);
      if (validateCompletionsArray(parsed).ok) {
        completions = parsed;
      }
    } catch {
      // Fall back to empty array
    }
  }

  let settings = defaultSettings();
  const rawSettings = safeGetItem(storage, STORAGE_KEYS.settings);
  if (rawSettings) {
    try {
      settings = normalizeSettings(JSON.parse(rawSettings));
    } catch {
      settings = defaultSettings();
    }
  } else {
    const mirroredTheme = safeGetItem(storage, STORAGE_KEYS.theme);
    if (VALID_THEMES.has(mirroredTheme)) {
      settings.theme = mirroredTheme;
    }
  }

  return { plan, completions, settings };
}

export function savePlan(plan, storage = globalThis.localStorage) {
  return safeSetItem(storage, STORAGE_KEYS.plan, JSON.stringify(plan));
}

export function saveCompletions(completions, storage = globalThis.localStorage) {
  return safeSetItem(storage, STORAGE_KEYS.completions, JSON.stringify(completions));
}

export function saveSettings(settings, storage = globalThis.localStorage) {
  const normalized = normalizeSettings(settings);
  const saved = safeSetItem(storage, STORAGE_KEYS.settings, JSON.stringify(normalized));
  if (normalized.theme === 'light' || normalized.theme === 'dark') {
    safeSetItem(storage, STORAGE_KEYS.theme, normalized.theme);
  } else {
    safeRemoveItem(storage, STORAGE_KEYS.theme);
  }
  return saved;
}

/**
 * Toggles completion for `dateKey` (adds if absent, removes if already present).
 */
export function toggleDayCompletion(completions, dateKey, dayId, durationMinutes = 0) {
  const list = Array.isArray(completions) ? completions : [];
  const exists = list.some((entry) => entry.dateKey === dateKey);
  if (exists) {
    return list.filter((entry) => entry.dateKey !== dateKey);
  }
  return [
    ...list,
    {
      dateKey,
      dayId,
      completedAt: new Date().toISOString(),
      durationMinutes: Math.max(0, Number(durationMinutes) || 0),
    },
  ];
}

/**
 * Ensures a completion record exists for `dateKey` without toggling it off.
 */
export function markDayCompleted(completions, dateKey, dayId, durationMinutes = 0) {
  const list = Array.isArray(completions) ? completions : [];
  const existingIdx = list.findIndex((entry) => entry.dateKey === dateKey);
  const mins = Math.max(0, Number(durationMinutes) || 0);

  if (existingIdx >= 0) {
    const existing = list[existingIdx];
    const updated = {
      ...existing,
      dayId: dayId || existing.dayId,
      durationMinutes: mins > 0 ? mins : existing.durationMinutes || 0,
    };
    return [...list.slice(0, existingIdx), updated, ...list.slice(existingIdx + 1)];
  }

  return [
    ...list,
    {
      dateKey,
      dayId,
      completedAt: new Date().toISOString(),
      durationMinutes: mins,
    },
  ];
}

/**
 * Computes weekly (Mon–Sun) completions, current streak, total sessions, and today's status.
 */
export function computeStats(completions, todayDate = new Date()) {
  const list = Array.isArray(completions) ? completions : [];
  const today = todayDate instanceof Date ? todayDate : new Date(todayDate);
  const todayKey = getLocalDateKey(today);

  const byDateKey = new Map();
  for (const entry of list) {
    if (entry && typeof entry.dateKey === 'string' && DATE_KEY_RE.test(entry.dateKey)) {
      byDateKey.set(entry.dateKey, entry);
    }
  }

  const isCompletedToday = byDateKey.has(todayKey);

  // Mon–Sun current week window
  const offsetFromMonday = (today.getDay() + 6) % 7;
  const weekCompletedDayIds = [];
  for (let i = 0; i < 7; i += 1) {
    const d = new Date(
      today.getFullYear(),
      today.getMonth(),
      today.getDate() - offsetFromMonday + i,
    );
    const key = getLocalDateKey(d);
    if (byDateKey.has(key)) {
      weekCompletedDayIds.push(DAY_IDS[i]);
    }
  }

  // Current streak: consecutive days ending today (or yesterday if today not yet done)
  let currentStreak = 0;
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  const startOffset = isCompletedToday
    ? 0
    : byDateKey.has(getLocalDateKey(yesterday))
      ? 1
      : -1;

  if (startOffset >= 0) {
    let offset = startOffset;
    while (true) {
      const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - offset);
      if (!byDateKey.has(getLocalDateKey(d))) break;
      currentStreak += 1;
      offset += 1;
    }
  }

  return {
    completedThisWeek: weekCompletedDayIds.length,
    weekCompletedDayIds,
    currentStreak,
    totalSessions: byDateKey.size,
    isCompletedToday,
  };
}

/**
 * Exports full app state as a versioned pretty JSON backup string.
 */
export function exportBackupJson(state) {
  const payload = {
    schema: 'my-workout-studio/v1',
    exportedAt: new Date().toISOString(),
    plan: state?.plan ?? createDefaultWeeklyPlan(),
    completions: Array.isArray(state?.completions) ? state.completions : [],
    settings: normalizeSettings(state?.settings),
  };
  return JSON.stringify(payload, null, 2);
}

/**
 * Strictly validates and parses a backup JSON string.
 */
export function parseBackupJson(jsonString) {
  if (typeof jsonString !== 'string' || !jsonString.trim()) {
    return { ok: false, error: 'Backup content is empty.' };
  }

  let parsed;
  try {
    parsed = JSON.parse(jsonString);
  } catch {
    return { ok: false, error: 'Invalid JSON format.' };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'Backup root must be a JSON object.' };
  }

  if (parsed.schema !== 'my-workout-studio/v1') {
    return {
      ok: false,
      error: `Unsupported backup schema "${parsed.schema ?? 'missing'}". Expected "my-workout-studio/v1".`,
    };
  }

  const planCheck = validatePlanStructure(parsed.plan);
  if (!planCheck.ok) {
    return planCheck;
  }

  const completionsCheck = validateCompletionsArray(parsed.completions);
  if (!completionsCheck.ok) {
    return completionsCheck;
  }

  if (
    parsed.settings !== undefined &&
    (typeof parsed.settings !== 'object' ||
      parsed.settings === null ||
      Array.isArray(parsed.settings))
  ) {
    return { ok: false, error: 'Settings must be an object when provided.' };
  }

  // Normalize missing optional arrays on days cleanly
  const normalizedPlan = structuredClone(parsed.plan);
  for (const dayId of DAY_IDS) {
    const day = normalizedPlan.days[dayId];
    if (!Array.isArray(day.warmupItems)) day.warmupItems = [];
    if (!Array.isArray(day.cooldownItems)) day.cooldownItems = [];
  }

  return {
    ok: true,
    data: {
      plan: normalizedPlan,
      completions: structuredClone(parsed.completions),
      settings: normalizeSettings(parsed.settings),
    },
  };
}

/**
 * Resets the saved plan to a fresh default 7-day plan and persists it.
 */
export function resetPlanToDefault(storage = globalThis.localStorage) {
  const freshPlan = createDefaultWeeklyPlan();
  savePlan(freshPlan, storage);
  return freshPlan;
}
