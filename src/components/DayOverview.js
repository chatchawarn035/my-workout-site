import { icon } from '../lib/icons.js';
import { formatTime } from '../lib/timerEngine.js';
import { esc, getDayTypeMeta, renderExerciseImage } from './uiHelpers.js';

const CARDIO_PRESET_MINUTES = [20, 25, 30];

function renderFormatChips(dayPlan) {
  const chips = [];

  if (dayPlan.estimatedMinutes > 0) {
    chips.push(
      `<span class="meta-chip">${icon('clock', 'icon-xs')} ~${esc(dayPlan.estimatedMinutes)} min</span>`,
    );
  }

  if (dayPlan.type === 'strength') {
    const sets = Number(dayPlan.sets) || 1;
    const workSec = Number(dayPlan.workSec) || 45;
    const restSec = Number(dayPlan.restSec) || 15;
    chips.push(
      `<span class="meta-chip">${icon('timer', 'icon-xs')} ${sets} ${sets === 1 ? 'set' : 'sets'} &bull; ${workSec}s work / ${restSec}s rest</span>`,
    );
    if (Number(dayPlan.restBetweenSetsSec) > 0 && sets > 1) {
      chips.push(
        `<span class="meta-chip">${esc(dayPlan.restBetweenSetsSec)}s set recovery</span>`,
      );
    }
    const exerciseCount = Array.isArray(dayPlan.exercises)
      ? dayPlan.exercises.length
      : 0;
    if (exerciseCount > 0) {
      chips.push(
        `<span class="meta-chip">${icon('dumbbell', 'icon-xs')} ${exerciseCount} exercises</span>`,
      );
    }
  } else if (dayPlan.type === 'cardio') {
    chips.push(
      `<span class="meta-chip">${icon('footprints', 'icon-xs')} 20&ndash;30 min low-impact</span>`,
    );
    const count = Array.isArray(dayPlan.exercises)
      ? dayPlan.exercises.length
      : 0;
    if (count > 0) {
      chips.push(
        `<span class="meta-chip">${count} ${count === 1 ? 'activity' : 'activities'}</span>`,
      );
    }
  } else if (dayPlan.type === 'recovery') {
    const count = Array.isArray(dayPlan.exercises)
      ? dayPlan.exercises.length
      : 0;
    if (count > 0) {
      chips.push(
        `<span class="meta-chip">${icon('heart', 'icon-xs')} ${count} ${count === 1 ? 'movement' : 'movements'}</span>`,
      );
    }
  }

  if (chips.length === 0) return '';
  return `<div class="hero-meta">${chips.join('')}</div>`;
}

function renderChecklistSection({
  title,
  minutes,
  items,
  badgeClass,
  iconName,
  repdbMap,
}) {
  if (!Array.isArray(items) || items.length === 0) return '';

  const rowsHtml = items
    .map((item) => {
      const hasInspect = Boolean(item?.repdbId);
      return `
        <li class="checklist-item">
          ${renderExerciseImage(item, repdbMap, {
            className: 'exercise-thumb',
            size: 'sm',
          })}
          <div style="flex:1;min-width:0">
            <div class="checklist-item-name">${esc(item.name)}</div>
            ${
              item.notes
                ? `<div class="checklist-item-notes">${esc(item.notes)}</div>`
                : ''
            }
          </div>
          ${
            hasInspect
              ? `<button
                  type="button"
                  class="btn btn-ghost btn-icon btn-sm"
                  data-action="inspect-exercise"
                  data-repdb-id="${esc(item.repdbId)}"
                  aria-label="Inspect ${esc(item.name)}"
                  title="View exercise details"
                >${icon('info', 'icon-sm')}</button>`
              : ''
          }
        </li>
      `;
    })
    .join('');

  return `
    <section class="section-block checklist-box" aria-label="${esc(title)}">
      <div class="section-header">
        <h3 class="section-title">
          ${icon(iconName, 'icon-sm')}
          <span>${esc(title)}</span>
        </h3>
        ${
          Number(minutes) > 0
            ? `<span class="badge ${esc(badgeClass)}">${esc(minutes)} min</span>`
            : ''
        }
      </div>
      <ul class="checklist-list">
        ${rowsHtml}
      </ul>
    </section>
  `;
}

function renderExerciseList(dayPlan, repdbMap) {
  const exercises = Array.isArray(dayPlan.exercises) ? dayPlan.exercises : [];
  if (exercises.length === 0) return '';

  const sectionHeading =
    dayPlan.type === 'cardio'
      ? 'Cardio Session'
      : dayPlan.type === 'recovery'
        ? 'Mobility & Recovery Flow'
        : 'Main Circuit';

  const cardsHtml = exercises
    .map((ex, idx) => {
      const durationChip =
        Number(ex.durationSec) > 0
          ? `<span class="badge badge-neutral">${icon('clock', 'icon-xs')} ${esc(formatTime(ex.durationSec))}</span>`
          : '';

      return `
        <article class="exercise-card" data-exercise-id="${esc(ex.id || idx)}">
          ${renderExerciseImage(ex, repdbMap, {
            className: 'exercise-thumb',
            size: 'md',
          })}

          <div class="exercise-card-body">
            <div class="exercise-card-top">
              <span class="exercise-step" aria-hidden="true">${idx + 1}</span>
              <h4 class="exercise-title">${esc(ex.name)}</h4>
            </div>

            <div class="exercise-meta">
              ${
                ex.targetReps
                  ? `<span class="badge badge-primary">${esc(ex.targetReps)}</span>`
                  : ''
              }
              ${durationChip}
              ${
                ex.tempo
                  ? `<span class="badge badge-neutral">${icon('zap', 'icon-xs')} ${esc(ex.tempo)}</span>`
                  : ''
              }
            </div>

            ${
              ex.notes
                ? `<p class="exercise-notes">${esc(ex.notes)}</p>`
                : ''
            }
          </div>

          ${
            ex.repdbId
              ? `<div class="exercise-actions">
                  <button
                    type="button"
                    class="btn btn-ghost btn-icon btn-sm"
                    data-action="inspect-exercise"
                    data-repdb-id="${esc(ex.repdbId)}"
                    aria-label="View instructions for ${esc(ex.name)}"
                    title="Instructions &amp; muscles"
                  >${icon('info', 'icon-sm')}</button>
                </div>`
              : ''
          }
        </article>
      `;
    })
    .join('');

  return `
    <section class="section-block" aria-label="${esc(sectionHeading)}">
      <div class="section-header">
        <h3 class="section-title">${esc(sectionHeading)}</h3>
        <span class="badge badge-neutral">${exercises.length} ${exercises.length === 1 ? 'exercise' : 'exercises'}</span>
      </div>
      <div class="exercise-list">
        ${cardsHtml}
      </div>
    </section>
  `;
}

function renderRestDayCard() {
  return `
    <section class="section-block rest-day-card" aria-label="Rest day guidance">
      <div class="stat-icon is-award" style="margin:0 auto 0.9rem;width:48px;height:48px" aria-hidden="true">
        ${icon('sparkles', 'icon-lg')}
      </div>
      <h3 class="hero-title" style="font-size:1.25rem">Recovery Builds Strength</h3>
      <p class="hero-subtitle" style="max-width:46ch;margin:0 auto 1.2rem">
        Your muscles repair and adapt on rest days. Hydrate well, aim for quality sleep,
        and enjoy a gentle stroll only if you feel like moving.
      </p>
      <button
        type="button"
        class="btn btn-secondary"
        data-action="select-day"
        data-day-id="mon"
      >
        <span>Preview Monday's Strength Circuit</span>
        ${icon('chevron-right', 'icon-sm')}
      </button>
    </section>
  `;
}

/**
 * Renders the selected day's full workout overview including Hero CTA card,
 * Cardio quick-launch presets, Warm-up checklist, Main Exercises list, and Cool-down checklist.
 *
 * Emitted data-action attributes:
 * - `data-action="start-guided"` (`data-day-id`)
 * - `data-action="start-cardio-preset"` (`data-day-id`, `data-minutes`)
 * - `data-action="toggle-complete"` (`data-day-id`)
 * - `data-action="edit-day"` (`data-day-id`)
 * - `data-action="select-day"` (`data-day-id="mon"` on Rest Day preview CTA)
 * - `data-action="inspect-exercise"` (`data-repdb-id`)
 *
 * @param {{
 *   dayPlan: Record<string, any>,
 *   isCompletedToday: boolean,
 *   isToday: boolean,
 *   repdbMap?: Map<string, Record<string, any>> | Record<string, any> | null
 * }} params
 * @returns {string}
 */
export function renderDayOverview({
  dayPlan,
  isCompletedToday = false,
  isToday = false,
  repdbMap = null,
}) {
  if (!dayPlan) {
    return `<div class="empty-state">Select a day to view your workout plan.</div>`;
  }

  const meta = getDayTypeMeta(dayPlan.type);
  const exercises = Array.isArray(dayPlan.exercises) ? dayPlan.exercises : [];
  const isRestOnly = dayPlan.type === 'rest' && exercises.length === 0;
  const startLabel =
    dayPlan.type === 'cardio'
      ? 'Start Cardio Session'
      : dayPlan.type === 'recovery'
        ? 'Start Recovery Session'
        : 'Start Guided Workout';

  const cardioPresetsHtml =
    dayPlan.type === 'cardio'
      ? `
        <div class="cardio-presets" role="group" aria-label="Quick start cardio duration">
          <span class="cardio-presets-label">${icon('timer', 'icon-xs')} Quick Stepper Timer:</span>
          ${CARDIO_PRESET_MINUTES.map(
            (minutes) => `
              <button
                type="button"
                class="preset-chip"
                data-action="start-cardio-preset"
                data-day-id="${esc(dayPlan.id)}"
                data-minutes="${minutes}"
              >
                ${icon('play', 'icon-xs')}
                ${minutes} min
              </button>
            `,
          ).join('')}
        </div>
      `
      : '';

  return `
    <div>
      <header class="hero-card" data-day-type="${esc(dayPlan.type || 'rest')}">
        <div class="hero-badges">
          <span class="badge badge-neutral">${esc(dayPlan.label || dayPlan.shortLabel || '')}</span>
          ${isToday ? '<span class="badge badge-primary">Today</span>' : ''}
          <span class="badge ${esc(meta.badgeClass)}">
            ${icon(meta.iconName, 'icon-xs')}
            ${esc(meta.label)}
          </span>
          ${
            isCompletedToday
              ? `<span class="badge badge-success">${icon('check-circle', 'icon-xs')} Completed</span>`
              : ''
          }
        </div>

        <h2 class="hero-title">${esc(dayPlan.title)}</h2>
        ${
          dayPlan.subtitle
            ? `<p class="hero-subtitle">${esc(dayPlan.subtitle)}</p>`
            : ''
        }

        ${renderFormatChips(dayPlan)}

        <div class="hero-actions">
          ${
            !isRestOnly
              ? `<button
                  type="button"
                  class="btn btn-primary btn-lg"
                  data-action="start-guided"
                  data-day-id="${esc(dayPlan.id)}"
                >
                  ${icon('play', 'icon-sm')}
                  <span>${esc(startLabel)}</span>
                </button>`
              : ''
          }

          <button
            type="button"
            class="btn ${isCompletedToday ? 'btn-success' : 'btn-secondary'}"
            data-action="toggle-complete"
            data-day-id="${esc(dayPlan.id)}"
            aria-pressed="${isCompletedToday ? 'true' : 'false'}"
          >
            ${icon(isCompletedToday ? 'check-circle' : 'check', 'icon-sm')}
            <span>${isCompletedToday ? 'Completed Today &#10003;' : 'Mark Complete'}</span>
          </button>

          <button
            type="button"
            class="btn btn-ghost"
            data-action="edit-day"
            data-day-id="${esc(dayPlan.id)}"
          >
            ${icon('edit', 'icon-sm')}
            <span>Edit Day</span>
          </button>
        </div>

        ${cardioPresetsHtml}
      </header>

      ${isRestOnly ? renderRestDayCard() : ''}

      ${renderChecklistSection({
        title: 'Warm-up',
        minutes: dayPlan.warmupMinutes,
        items: dayPlan.warmupItems,
        badgeClass: 'badge-warmup',
        iconName: 'flame',
        repdbMap,
      })}

      ${renderExerciseList(dayPlan, repdbMap)}

      ${renderChecklistSection({
        title: 'Cool-down & Stretching',
        minutes: dayPlan.cooldownMinutes,
        items: dayPlan.cooldownItems,
        badgeClass: 'badge-cooldown',
        iconName: 'sparkles',
        repdbMap,
      })}
    </div>
  `;
}
