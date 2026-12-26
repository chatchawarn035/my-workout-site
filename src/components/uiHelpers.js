import { icon } from '../lib/icons.js';
import {
  getRepDBFallbackImageUrl,
  getRepDBImageUrl,
} from '../data/repdbConfig.js';

const HTML_ESCAPE_MAP = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

/**
 * Escapes HTML special characters for safe template literal interpolation.
 *
 * @param {unknown} value
 * @returns {string}
 */
export function esc(value) {
  if (value === null || value === undefined) return '';
  return String(value).replace(/[&<>"']/g, (ch) => HTML_ESCAPE_MAP[ch]);
}

/**
 * Formats snake_case or hyphenated RepDB taxonomy strings into readable title case.
 *
 * @param {string | undefined | null} value
 * @returns {string}
 */
export function formatHumanTag(value) {
  if (!value) return '';
  return String(value)
    .replace(/[_-]+/g, ' ')
    .trim()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

const DAY_TYPE_META = {
  strength: {
    label: 'Strength',
    badgeClass: 'badge-strength',
    iconName: 'dumbbell',
  },
  cardio: {
    label: 'Cardio',
    badgeClass: 'badge-cardio',
    iconName: 'footprints',
  },
  recovery: {
    label: 'Recovery',
    badgeClass: 'badge-recovery',
    iconName: 'heart',
  },
  rest: {
    label: 'Rest',
    badgeClass: 'badge-rest',
    iconName: 'moon',
  },
};

/**
 * Returns display metadata (label, badge CSS class, icon name) for a DayType.
 *
 * @param {'strength' | 'cardio' | 'recovery' | 'rest' | string} type
 * @returns {{ label: string, badgeClass: string, iconName: string }}
 */
export function getDayTypeMeta(type) {
  return (
    DAY_TYPE_META[type] || {
      label: formatHumanTag(type) || 'Workout',
      badgeClass: 'badge-neutral',
      iconName: 'dumbbell',
    }
  );
}

/**
 * Resolves a RepDB exercise entry from either a Map or plain object index.
 *
 * @param {Map<string, Record<string, any>> | Record<string, any> | null | undefined} repdbMap
 * @param {string | undefined | null} repdbId
 * @returns {Record<string, any> | null}
 */
function lookupRepDB(repdbMap, repdbId) {
  if (!repdbId || !repdbMap) return null;
  if (typeof repdbMap.get === 'function') {
    return repdbMap.get(repdbId) || null;
  }
  return repdbMap[repdbId] || null;
}

/**
 * Renders a RepDB 512px flat illustration thumbnail with lazy loading,
 * one-shot GitHub raw fallback via inline `onerror`, and a clean icon badge fallback.
 *
 * Accepts either a workout/checklist item (with `repdbId` / `customIcon` / `name`)
 * or a raw RepDB exercise object (with `image` / `name`).
 *
 * @param {Record<string, any> | null | undefined} item
 * @param {Map<string, Record<string, any>> | Record<string, any> | null | undefined} repdbMap
 * @param {{ className?: string, size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl' }} [options]
 * @returns {string}
 */
export function renderExerciseImage(
  item,
  repdbMap,
  { className = 'exercise-thumb', size = 'md' } = {},
) {
  const repdbEntry = item?.repdbId
    ? lookupRepDB(repdbMap, item.repdbId)
    : item?.image
      ? item
      : null;

  const fallbackIconName = item?.customIcon || 'dumbbell';
  const primary = repdbEntry?.image ? getRepDBImageUrl(repdbEntry.image) : null;
  const fallback = repdbEntry?.image
    ? getRepDBFallbackImageUrl(repdbEntry.image)
    : null;
  const altText = item?.name || repdbEntry?.name || 'Exercise illustration';

  if (primary) {
    const onErrorHandler =
      "if(!this.dataset.tried&&this.dataset.fallback){this.dataset.tried='1';this.src=this.dataset.fallback;}else{this.parentElement.classList.add('thumb-fallback');this.remove();}";

    return `<div class="${esc(className)} thumb-${esc(size)}"><img src="${esc(primary)}" data-fallback="${esc(fallback || '')}" data-fallback-src="${esc(fallback || '')}" alt="${esc(altText)}" loading="lazy" decoding="async" onerror="${onErrorHandler}" /><span class="thumb-fallback-icon" aria-hidden="true">${icon(fallbackIconName)}</span></div>`;
  }

  return `<div class="${esc(className)} thumb-${esc(size)} thumb-fallback thumb-placeholder" aria-hidden="true"><span class="thumb-fallback-icon">${icon(fallbackIconName)}</span></div>`;
}
