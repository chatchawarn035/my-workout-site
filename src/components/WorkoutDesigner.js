import { DAY_IDS, DAY_META } from '../data/defaultPlan.js';
import { icon } from '../lib/icons.js';
import { esc, getDayTypeMeta, renderExerciseImage } from './uiHelpers.js';

const DAY_TYPE_OPTIONS = [
  { value: 'strength', label: 'Strength Circuit' },
  { value: 'cardio', label: 'Cardio Session' },
  { value: 'recovery', label: 'Active Recovery' },
  { value: 'rest', label: 'Rest Day' },
];

function renderDaySelectorPills(plan, selectedDayId) {
  const days = plan?.days || {};
  return DAY_IDS.map((dayId) => {
    const day = days[dayId] || {};
    const meta = getDayTypeMeta(day.type || 'rest');
    const isActive = dayId === selectedDayId;
    const shortLabel = day.shortLabel || DAY_META[dayId]?.shortLabel || dayId;
    const exCount = Array.isArray(day.exercises) ? day.exercises.length : 0;

    return `
      <button
        type="button"
        class="day-pill day-type-${esc(day.type || 'rest')}${isActive ? ' is-active' : ''}"
        data-action="select-day"
        data-day-id="${esc(dayId)}"
        aria-pressed="${isActive ? 'true' : 'false'}"
        aria-label="Edit ${esc(day.label || shortLabel)} (${esc(meta.label)}, ${exCount} exercises)"
      >
        <span class="day-pill-short">${esc(shortLabel)}</span>
        <span class="day-pill-type">
          ${icon(meta.iconName, 'icon-xs')}
          <span>${esc(meta.label)}</span>
        </span>
      </button>
    `;
  }).join('');
}

function renderExerciseEditorRow(ex, idx, total, dayId, repdbMap) {
  const isFirst = idx === 0;
  const isLast = idx === total - 1;
  const durationVal =
    typeof ex.durationSec === 'number' && ex.durationSec > 0 ? ex.durationSec : '';

  return `
    <article class="designer-exercise-row" data-exercise-index="${idx}">
      <div class="designer-exercise-head" style="flex-wrap: wrap;">
        <div style="display: flex; align-items: center; gap: 0.75rem; flex: 1; min-width: 220px;">
          <span class="exercise-step" aria-label="Exercise ${idx + 1}">${idx + 1}</span>
          ${renderExerciseImage(ex, repdbMap, { className: 'exercise-thumb', size: 'sm' })}
          <div style="flex: 1; min-width: 0;">
            <label class="sr-only" for="ex-name-${esc(dayId)}-${idx}">Exercise Name</label>
            <input
              id="ex-name-${esc(dayId)}-${idx}"
              type="text"
              class="input"
              style="font-weight: 700;"
              value="${esc(ex.name || '')}"
              placeholder="Exercise name"
              data-designer-ex-field="name"
              data-day-id="${esc(dayId)}"
              data-index="${idx}"
            />
            <div style="margin-top: 0.2rem; font-size: 0.74rem; color: var(--text-subtle);">
              ${ex.repdbId ? `RepDB &bull; ${esc(ex.repdbId)}` : 'Custom movement'}
            </div>
          </div>
        </div>

        <div class="exercise-actions" role="group" aria-label="Exercise order and actions">
          ${
            ex.repdbId
              ? `<button
                  type="button"
                  class="btn btn-ghost btn-icon btn-sm"
                  data-action="inspect-exercise"
                  data-repdb-id="${esc(ex.repdbId)}"
                  title="View RepDB instructions"
                  aria-label="Inspect ${esc(ex.name || 'exercise')}"
                >${icon('info', 'icon-sm')}</button>`
              : ''
          }
          <button
            type="button"
            class="btn btn-secondary btn-icon btn-sm"
            data-action="move-exercise"
            data-day-id="${esc(dayId)}"
            data-index="${idx}"
            data-dir="-1"
            ${isFirst ? 'disabled' : ''}
            title="Move up"
            aria-label="Move ${esc(ex.name || 'exercise')} up"
          >${icon('arrow-up', 'icon-sm')}</button>
          <button
            type="button"
            class="btn btn-secondary btn-icon btn-sm"
            data-action="move-exercise"
            data-day-id="${esc(dayId)}"
            data-index="${idx}"
            data-dir="1"
            ${isLast ? 'disabled' : ''}
            title="Move down"
            aria-label="Move ${esc(ex.name || 'exercise')} down"
          >${icon('arrow-down', 'icon-sm')}</button>
          <button
            type="button"
            class="btn btn-danger btn-icon btn-sm"
            data-action="delete-exercise"
            data-day-id="${esc(dayId)}"
            data-index="${idx}"
            title="Remove exercise"
            aria-label="Remove ${esc(ex.name || 'exercise')}"
          >${icon('trash', 'icon-sm')}</button>
        </div>
      </div>

      <div class="form-grid">
        <div class="field">
          <label class="field-label" for="ex-reps-${esc(dayId)}-${idx}">Target Reps</label>
          <input
            id="ex-reps-${esc(dayId)}-${idx}"
            type="text"
            class="input"
            value="${esc(ex.targetReps || '')}"
            placeholder="e.g. 10–12 reps"
            data-designer-ex-field="targetReps"
            data-day-id="${esc(dayId)}"
            data-index="${idx}"
          />
        </div>

        <div class="field">
          <label class="field-label" for="ex-tempo-${esc(dayId)}-${idx}">Tempo / Cue</label>
          <input
            id="ex-tempo-${esc(dayId)}-${idx}"
            type="text"
            class="input"
            value="${esc(ex.tempo || '')}"
            placeholder="e.g. Pause 2s at bottom"
            data-designer-ex-field="tempo"
            data-day-id="${esc(dayId)}"
            data-index="${idx}"
          />
        </div>

        <div class="field">
          <label class="field-label" for="ex-dur-${esc(dayId)}-${idx}">Duration (sec, optional)</label>
          <input
            id="ex-dur-${esc(dayId)}-${idx}"
            type="number"
            min="0"
            max="7200"
            step="5"
            class="input"
            value="${esc(durationVal)}"
            placeholder="e.g. 30 for Plank, 1500 for Stepper"
            data-designer-ex-field="durationSec"
            data-day-id="${esc(dayId)}"
            data-index="${idx}"
          />
        </div>

        <div class="field">
          <label class="field-label" for="ex-notes-${esc(dayId)}-${idx}">Notes</label>
          <input
            id="ex-notes-${esc(dayId)}-${idx}"
            type="text"
            class="input"
            value="${esc(ex.notes || '')}"
            placeholder="Form cues, stance, or modification notes"
            data-designer-ex-field="notes"
            data-day-id="${esc(dayId)}"
            data-index="${idx}"
          />
        </div>
      </div>
    </article>
  `;
}

function renderChecklistEditor({ title, listKey, variant, iconName, items, dayId, repdbMap }) {
  const safeItems = Array.isArray(items) ? items : [];
  const rowsHtml = safeItems
    .map(
      (item, idx) => `
        <li class="checklist-item" style="align-items: flex-start;">
          ${renderExerciseImage(item, repdbMap, {
            className: 'exercise-thumb',
            size: 'sm',
          })}
          <div class="stack-sm" style="flex: 1; min-width: 0;">
            <input
              type="text"
              class="input"
              value="${esc(item.name || '')}"
              placeholder="Movement name"
              aria-label="${esc(title)} item ${idx + 1} name"
              data-designer-checklist-field="name"
              data-list="${esc(listKey)}"
              data-day-id="${esc(dayId)}"
              data-index="${idx}"
            />
            <input
              type="text"
              class="input"
              value="${esc(item.notes || '')}"
              placeholder="Duration / cue (e.g. 30s per side)"
              aria-label="${esc(title)} item ${idx + 1} notes"
              data-designer-checklist-field="notes"
              data-list="${esc(listKey)}"
              data-day-id="${esc(dayId)}"
              data-index="${idx}"
            />
          </div>
          <button
            type="button"
            class="btn btn-ghost btn-icon btn-sm"
            data-action="remove-checklist-item"
            data-list="${esc(listKey)}"
            data-day-id="${esc(dayId)}"
            data-index="${idx}"
            title="Remove item"
            aria-label="Remove ${esc(item.name || 'item')}"
          >${icon('trash', 'icon-sm')}</button>
        </li>
      `,
    )
    .join('');

  return `
    <section class="checklist-box" aria-label="${esc(title)} editor">
      <div class="section-header">
        <h3 class="section-title">
          ${icon(iconName, 'icon-sm')}
          <span>${esc(title)}</span>
        </h3>
        <span class="badge badge-${esc(variant)}">${safeItems.length} ${safeItems.length === 1 ? 'item' : 'items'}</span>
      </div>

      ${
        safeItems.length > 0
          ? `<ul class="stack-sm" style="list-style: none; margin: 0 0 0.85rem; padding: 0;">${rowsHtml}</ul>`
          : `<p style="font-size: 0.86rem; color: var(--text-subtle); margin: 0 0 0.85rem;">No ${esc(title.toLowerCase())} items yet. Add one below.</p>`
      }

      <div class="form-grid" data-checklist-add-group="${esc(listKey)}" style="padding-top: 0.75rem; border-top: 1px dashed var(--border);">
        <input
          type="text"
          class="input"
          placeholder="New ${esc(variant === 'warmup' ? 'warm-up' : 'cool-down')} movement..."
          data-checklist-new-name="${esc(listKey)}"
          aria-label="New ${esc(title)} item name"
        />
        <div style="display: flex; gap: 0.5rem;">
          <input
            type="text"
            class="input"
            placeholder="Notes (e.g. 30s / side)"
            data-checklist-new-notes="${esc(listKey)}"
            aria-label="New ${esc(title)} item notes"
          />
          <button
            type="button"
            class="btn btn-secondary btn-sm"
            data-action="add-checklist-item"
            data-list="${esc(listKey)}"
            data-day-id="${esc(dayId)}"
          >${icon('plus', 'icon-xs')} Add</button>
        </div>
      </div>
    </section>
  `;
}

/**
 * Renders the full Workout Designer view for customizing any day in the weekly plan.
 *
 * Emitted data-action attributes:
 * - `select-day` (`data-day-id`)
 * - `open-repdb-browser` (`data-day-id`)
 * - `open-custom-exercise` (`data-day-id`)
 * - `reset-day` (`data-day-id`)
 * - `reset-plan`
 * - `start-guided` (`data-day-id`)
 * - `move-exercise` (`data-day-id`, `data-index`, `data-dir="-1"|"1"`)
 * - `delete-exercise` (`data-day-id`, `data-index`)
 * - `inspect-exercise` (`data-repdb-id`)
 * - `add-checklist-item` (`data-list="warmupItems"|"cooldownItems"`, `data-day-id`)
 * - `remove-checklist-item` (`data-list="warmupItems"|"cooldownItems"`, `data-day-id`, `data-index`)
 *
 * Emitted live-edit input attributes (auto-save to localStorage without losing focus):
 * - `data-designer-day-field` (`data-day-id`)
 * - `data-designer-ex-field` (`data-day-id`, `data-index`)
 * - `data-designer-checklist-field` (`data-list`, `data-day-id`, `data-index`)
 *
 * @param {{ plan: Record<string, any>, selectedDayId: string, repdbMap: Map<string, any> }} params
 * @returns {string}
 */
export function renderWorkoutDesigner({ plan, selectedDayId, repdbMap }) {
  const dayId = DAY_IDS.includes(selectedDayId) ? selectedDayId : 'mon';
  const dayPlan = plan?.days?.[dayId];
  if (!dayPlan) return '';

  const typeMeta = getDayTypeMeta(dayPlan.type);
  const exercises = Array.isArray(dayPlan.exercises) ? dayPlan.exercises : [];

  return `
    <div class="designer-layout">
      <header class="hero-card" data-day-type="${esc(dayPlan.type || 'rest')}">
        <div class="hero-badges">
          <span class="badge ${esc(typeMeta.badgeClass)}">${icon(typeMeta.iconName, 'icon-xs')} Editing ${esc(dayPlan.label || dayId)}</span>
          <span class="badge badge-success">${icon('check-circle', 'icon-xs')} Auto-saves locally</span>
        </div>
        <h1 class="hero-title">Workout Designer</h1>
        <p class="hero-subtitle">Customize any day's schedule, intervals, exercises, and warm-up or cool-down checklists.</p>
        <div class="hero-actions">
          <button
            type="button"
            class="btn btn-primary"
            data-action="open-repdb-browser"
            data-day-id="${esc(dayId)}"
          >${icon('plus', 'icon-sm')} Add from RepDB (708)</button>
          <button
            type="button"
            class="btn btn-secondary"
            data-action="open-custom-exercise"
            data-day-id="${esc(dayId)}"
          >${icon('edit', 'icon-sm')} Add Custom Exercise</button>
          ${
            dayPlan.type !== 'rest' || exercises.length > 0
              ? `<button
                  type="button"
                  class="btn btn-ghost"
                  data-action="start-guided"
                  data-day-id="${esc(dayId)}"
                >${icon('play', 'icon-sm')} Test in Player</button>`
              : ''
          }
        </div>
      </header>

      <div class="week-strip" role="group" aria-label="Choose day to edit" style="margin-bottom: 0;">
        ${renderDaySelectorPills(plan, dayId)}
      </div>

      <section class="designer-card" aria-label="Day settings">
        <div class="section-header">
          <h2 class="section-title">
            ${icon('sliders', 'icon-sm')}
            <span>${esc(dayPlan.label || dayId)} Settings</span>
          </h2>
          <div style="display: flex; gap: 0.4rem; flex-wrap: wrap;">
            <button
              type="button"
              class="btn btn-ghost btn-sm"
              data-action="reset-day"
              data-day-id="${esc(dayId)}"
              title="Reset ${esc(dayPlan.label || dayId)} to default"
            >${icon('rotate-ccw', 'icon-xs')} Reset Day</button>
            <button
              type="button"
              class="btn btn-ghost btn-sm"
              data-action="reset-plan"
              title="Reset entire 7-day plan to default"
            >${icon('refresh', 'icon-xs')} Reset Plan</button>
          </div>
        </div>

        <div class="form-grid">
          <div class="field">
            <label class="field-label" for="designer-title">Day Title</label>
            <input
              id="designer-title"
              type="text"
              class="input"
              value="${esc(dayPlan.title || '')}"
              placeholder="e.g. Full-Body Strength Circuit"
              data-designer-day-field="title"
              data-day-id="${esc(dayId)}"
            />
          </div>

          <div class="field">
            <label class="field-label" for="designer-subtitle">Subtitle</label>
            <input
              id="designer-subtitle"
              type="text"
              class="input"
              value="${esc(dayPlan.subtitle || '')}"
              placeholder="Short description of today's focus"
              data-designer-day-field="subtitle"
              data-day-id="${esc(dayId)}"
            />
          </div>

          <div class="field">
            <label class="field-label" for="designer-type">Day Type</label>
            <select
              id="designer-type"
              class="select"
              data-designer-day-field="type"
              data-day-id="${esc(dayId)}"
            >
              ${DAY_TYPE_OPTIONS.map(
                (opt) =>
                  `<option value="${opt.value}"${dayPlan.type === opt.value ? ' selected' : ''}>${esc(opt.label)}</option>`,
              ).join('')}
            </select>
          </div>

          <div class="field">
            <label class="field-label" for="designer-est">Estimated Minutes</label>
            <input
              id="designer-est"
              type="number"
              min="0"
              max="240"
              class="input"
              value="${esc(dayPlan.estimatedMinutes ?? 0)}"
              data-designer-day-field="estimatedMinutes"
              data-day-id="${esc(dayId)}"
            />
          </div>

          <div class="field">
            <label class="field-label" for="designer-sets">Sets</label>
            <input
              id="designer-sets"
              type="number"
              min="0"
              max="10"
              class="input"
              value="${esc(dayPlan.sets ?? 0)}"
              data-designer-day-field="sets"
              data-day-id="${esc(dayId)}"
            />
          </div>

          <div class="field">
            <label class="field-label" for="designer-work">Work (sec)</label>
            <input
              id="designer-work"
              type="number"
              min="0"
              max="3600"
              step="5"
              class="input"
              value="${esc(dayPlan.workSec ?? 0)}"
              data-designer-day-field="workSec"
              data-day-id="${esc(dayId)}"
            />
          </div>

          <div class="field">
            <label class="field-label" for="designer-rest">Rest (sec)</label>
            <input
              id="designer-rest"
              type="number"
              min="0"
              max="600"
              step="5"
              class="input"
              value="${esc(dayPlan.restSec ?? 0)}"
              data-designer-day-field="restSec"
              data-day-id="${esc(dayId)}"
            />
          </div>

          <div class="field">
            <label class="field-label" for="designer-set-rest">Rest Between Sets (sec)</label>
            <input
              id="designer-set-rest"
              type="number"
              min="0"
              max="600"
              step="5"
              class="input"
              value="${esc(dayPlan.restBetweenSetsSec ?? 0)}"
              data-designer-day-field="restBetweenSetsSec"
              data-day-id="${esc(dayId)}"
            />
          </div>

          <div class="field">
            <label class="field-label" for="designer-warmup">Warm-up (min)</label>
            <input
              id="designer-warmup"
              type="number"
              min="0"
              max="30"
              class="input"
              value="${esc(dayPlan.warmupMinutes ?? 0)}"
              data-designer-day-field="warmupMinutes"
              data-day-id="${esc(dayId)}"
            />
          </div>

          <div class="field">
            <label class="field-label" for="designer-cooldown">Cool-down (min)</label>
            <input
              id="designer-cooldown"
              type="number"
              min="0"
              max="30"
              class="input"
              value="${esc(dayPlan.cooldownMinutes ?? 0)}"
              data-designer-day-field="cooldownMinutes"
              data-day-id="${esc(dayId)}"
            />
          </div>
        </div>
      </section>

      <section class="designer-card" aria-label="Exercises editor">
        <div class="section-header" style="flex-wrap: wrap;">
          <h2 class="section-title">
            ${icon('dumbbell', 'icon-sm')}
            <span>Exercises (${exercises.length})</span>
          </h2>
          <div style="display: flex; flex-wrap: wrap; gap: 0.45rem;">
            <button
              type="button"
              class="btn btn-primary btn-sm"
              data-action="open-repdb-browser"
              data-day-id="${esc(dayId)}"
            >${icon('plus', 'icon-xs')} Add from RepDB (708)</button>
            <button
              type="button"
              class="btn btn-secondary btn-sm"
              data-action="open-custom-exercise"
              data-day-id="${esc(dayId)}"
            >${icon('edit', 'icon-xs')} Add Custom Exercise</button>
          </div>
        </div>

        ${
          exercises.length > 0
            ? `<div class="stack-md">
                ${exercises
                  .map((ex, idx) =>
                    renderExerciseEditorRow(ex, idx, exercises.length, dayId, repdbMap),
                  )
                  .join('')}
              </div>`
            : `<div class="empty-state">
                <p style="font-weight: 700; color: var(--text); margin-bottom: 0.35rem;">No exercises on ${esc(dayPlan.label || dayId)} yet</p>
                <p style="margin-bottom: 1rem;">Pick from 708 illustrated RepDB exercises or add a custom movement like Mini Stepper or Yoga Flow.</p>
                <div style="display: flex; justify-content: center; gap: 0.5rem; flex-wrap: wrap;">
                  <button
                    type="button"
                    class="btn btn-primary btn-sm"
                    data-action="open-repdb-browser"
                    data-day-id="${esc(dayId)}"
                  >${icon('search', 'icon-xs')} Browse RepDB (708)</button>
                  <button
                    type="button"
                    class="btn btn-secondary btn-sm"
                    data-action="open-custom-exercise"
                    data-day-id="${esc(dayId)}"
                  >${icon('plus', 'icon-xs')} Add Custom</button>
                </div>
              </div>`
        }
      </section>

      <div class="form-grid">
        ${renderChecklistEditor({
          title: 'Warm-up Checklist',
          listKey: 'warmupItems',
          variant: 'warmup',
          iconName: 'flame',
          items: dayPlan.warmupItems,
          dayId,
          repdbMap,
        })}
        ${renderChecklistEditor({
          title: 'Cool-down Checklist',
          listKey: 'cooldownItems',
          variant: 'cooldown',
          iconName: 'heart',
          items: dayPlan.cooldownItems,
          dayId,
          repdbMap,
        })}
      </div>
    </div>
  `;
}
