import { DAY_IDS } from '../data/defaultPlan.js';
import { icon } from '../lib/icons.js';
import { esc, getDayTypeMeta } from './uiHelpers.js';

const DEFAULT_SHORT_LABELS = {
  mon: 'Mon',
  tue: 'Tue',
  wed: 'Wed',
  thu: 'Thu',
  fri: 'Fri',
  sat: 'Sat',
  sun: 'Sun',
};

function hasCompletedDay(weekCompletedDayIds, dayId) {
  if (!weekCompletedDayIds) return false;
  if (typeof weekCompletedDayIds.has === 'function') {
    return weekCompletedDayIds.has(dayId);
  }
  if (Array.isArray(weekCompletedDayIds)) {
    return weekCompletedDayIds.includes(dayId);
  }
  return false;
}

function getPillTypeLabel(day, meta) {
  if (
    day?.type === 'cardio' &&
    typeof day.title === 'string' &&
    day.title.toLowerCase().includes('stepper')
  ) {
    return 'Stepper';
  }
  return meta.label;
}

/**
 * Renders the top weekly progress / streak stats bar and the 7-day interactive schedule strip.
 *
 * Emitted data-action attributes:
 * - `data-action="select-day"` with `data-day-id="<dayId>"`
 *
 * @param {{
 *   plan: Record<string, any>,
 *   selectedDayId: string,
 *   todayDayId: string,
 *   stats?: {
 *     completedThisWeek?: number,
 *     weekCompletedDayIds?: Set<string> | string[],
 *     currentStreak?: number,
 *     totalSessions?: number,
 *     isCompletedToday?: boolean
 *   }
 * }} params
 * @returns {string}
 */
export function renderWeeklySchedule({
  plan,
  selectedDayId,
  todayDayId,
  stats = {},
}) {
  const days = plan?.days || {};
  const activeDaysCount =
    DAY_IDS.filter((id) => days[id]?.type && days[id].type !== 'rest').length ||
    6;

  const completedThisWeek = Number(stats?.completedThisWeek) || 0;
  const currentStreak = Number(stats?.currentStreak) || 0;
  const totalSessions = Number(stats?.totalSessions) || 0;

  const dayPillsHtml = DAY_IDS.map((dayId) => {
    const day = days[dayId] || {};
    const meta = getDayTypeMeta(day.type || 'rest');
    const isActive = selectedDayId === dayId;
    const isToday = todayDayId === dayId;
    const isDone = hasCompletedDay(stats?.weekCompletedDayIds, dayId);
    const shortLabel = day.shortLabel || DEFAULT_SHORT_LABELS[dayId] || dayId;
    const typeLabel = getPillTypeLabel(day, meta);

    const classes = [
      'day-pill',
      isActive ? 'is-active' : '',
      isToday ? 'is-today' : '',
      isDone ? 'is-done' : '',
    ]
      .filter(Boolean)
      .join(' ');

    const ariaLabelParts = [
      day.label || shortLabel,
      typeLabel,
      isToday ? 'Today' : '',
      isDone ? 'Completed this week' : '',
    ].filter(Boolean);

    return `
      <button
        type="button"
        class="${classes}"
        data-action="select-day"
        data-day-id="${esc(dayId)}"
        aria-pressed="${isActive ? 'true' : 'false'}"
        aria-label="${esc(ariaLabelParts.join(', '))}"
      >
        ${
          isDone
            ? `<span class="day-pill-check" title="Completed this week" aria-hidden="true">${icon('check')}</span>`
            : ''
        }
        <span class="day-pill-short">${esc(shortLabel)}</span>
        <span class="day-pill-type">
          ${icon(meta.iconName, 'icon-xs')}
          <span>${esc(typeLabel)}</span>
        </span>
      </button>
    `;
  }).join('');

  return `
    <section aria-label="Weekly workout schedule">
      <div class="stats-bar" aria-label="Workout statistics">
        <div class="stat-card">
          <span class="stat-icon" aria-hidden="true">${icon('calendar', 'icon-sm')}</span>
          <div style="min-width:0">
            <div class="stat-value">${completedThisWeek} / ${activeDaysCount}</div>
            <div class="stat-label">This week</div>
          </div>
        </div>

        <div class="stat-card">
          <span class="stat-icon is-flame" aria-hidden="true">${icon('flame', 'icon-sm')}</span>
          <div style="min-width:0">
            <div class="stat-value">${currentStreak}d</div>
            <div class="stat-label">Streak</div>
          </div>
        </div>

        <div class="stat-card">
          <span class="stat-icon is-award" aria-hidden="true">${icon('award', 'icon-sm')}</span>
          <div style="min-width:0">
            <div class="stat-value">${totalSessions}</div>
            <div class="stat-label">Completed</div>
          </div>
        </div>
      </div>

      <div class="week-strip" role="group" aria-label="Select day of the week">
        ${dayPillsHtml}
      </div>
    </section>
  `;
}
