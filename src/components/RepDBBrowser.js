import { DAY_IDS, DAY_META } from '../data/defaultPlan.js';
import {
  REPDB_ATTRIBUTION,
  filterRepDBExercises,
  getRepDBFilterOptions,
} from '../data/repdbConfig.js';
import { icon } from '../lib/icons.js';
import { esc, formatHumanTag, renderExerciseImage } from './uiHelpers.js';

const PAGE_SIZE = 24;

/**
 * Builds a ready-to-save WorkoutExercise item from a RepDB exercise entry
 * with sensible default reps/duration, tempo, and coaching note.
 *
 * @param {Record<string, any>} repdbEx
 * @returns {Record<string, any>}
 */
export function buildWorkoutExerciseFromRepDB(repdbEx) {
  const category = String(repdbEx?.category || '').toLowerCase();
  const tags = Array.isArray(repdbEx?.tags)
    ? repdbEx.tags.map((t) => String(t).toLowerCase())
    : [];
  const isHold =
    tags.includes('isometric') ||
    /hold|plank|stretch|pose/i.test(String(repdbEx?.name || ''));
  const isCardio = category === 'cardio';
  const isStretch = category === 'stretching' || category === 'mobility';

  let targetReps = repdbEx?.isUnilateral ? '8–10 reps / side' : '10–12 reps';
  let durationSec;
  let tempo = 'Controlled tempo';

  if (isCardio) {
    targetReps = '15–20 minutes';
    durationSec = 1200;
    tempo = 'Steady conversational pace';
  } else if (isStretch) {
    targetReps = repdbEx?.isUnilateral ? '30s / side' : '45–60 seconds';
    durationSec = 45;
    tempo = 'Slow deep breathing';
  } else if (isHold) {
    targetReps = '20–30 seconds';
    durationSec = 30;
    tempo = 'Steady isometric hold';
  }

  const firstTip =
    Array.isArray(repdbEx?.tips) && repdbEx.tips.length > 0
      ? String(repdbEx.tips[0])
      : '';
  const desc = typeof repdbEx?.description === 'string' ? repdbEx.description : '';
  const notes = firstTip || desc.slice(0, 140);

  const item = {
    id: `ex-${repdbEx.id}-${Date.now().toString(36).slice(-4)}`,
    name: repdbEx.name || 'Exercise',
    repdbId: repdbEx.id,
    targetReps,
    tempo,
    notes,
  };
  if (durationSec) {
    item.durationSec = durationSec;
  }
  return item;
}

function getDifficultyBadgeClass(difficulty) {
  const key = String(difficulty || '').toLowerCase();
  if (key === 'beginner') return 'badge-success';
  if (key === 'intermediate') return 'badge-warmup';
  if (key === 'advanced') return 'badge-strength';
  return 'badge-neutral';
}

/**
 * Creates a reusable RepDB 708-exercise browser controller that can mount
 * either inline as the dedicated "Library" tab (`mode: 'page'`) or inside a
 * modal from the Workout Designer (`mode: 'modal'`).
 *
 * @param {{
 *   onAddExercise?: (repdbExercise: Record<string, any>, targetDayId: string) => void,
 *   onInspectExercise?: (repdbExercise: Record<string, any>) => void
 * }} callbacks
 */
export function createRepDBBrowser({ onAddExercise, onInspectExercise } = {}) {
  let exercises = [];
  let repdbMap = new Map();
  let filterOptions = { bodyParts: [], difficulties: [], categories: [] };

  const state = {
    query: '',
    bodyPart: 'all',
    difficulty: 'all',
    category: 'all',
    bodyweightOnly: false,
    visibleCount: PAGE_SIZE,
    targetDayId: 'mon',
    plan: null,
    mode: 'page',
  };

  /** @type {HTMLElement | null} */
  let hostContainer = null;
  /** @type {(() => void) | null} */
  let closeCallback = null;
  /** @type {Array<Record<string, any>>} */
  let filteredCache = [];
  let keydownHandler = null;
  let searchTimer = null;

  function recomputeFiltered() {
    filteredCache = filterRepDBExercises(exercises, {
      query: state.query,
      bodyPart: state.bodyPart,
      difficulty: state.difficulty,
      category: state.category,
      bodyweightOnly: state.bodyweightOnly,
    });
    return filteredCache;
  }

  function hasActiveFilters() {
    return (
      Boolean(state.query.trim()) ||
      state.bodyPart !== 'all' ||
      state.difficulty !== 'all' ||
      state.category !== 'all' ||
      state.bodyweightOnly
    );
  }

  function getDayOptionLabel(dayId) {
    const day = state.plan?.days?.[dayId];
    const shortLabel = day?.shortLabel || DAY_META[dayId]?.shortLabel || dayId;
    const title = day?.title || '';
    return title ? `${shortLabel} — ${title}` : shortLabel;
  }

  function renderCardHtml(ex) {
    const bodyPartLabel = formatHumanTag(ex.bodyPart);
    const difficultyLabel = formatHumanTag(ex.difficulty);
    const primaryMuscles = Array.isArray(ex.primaryMuscles)
      ? ex.primaryMuscles.slice(0, 2).map(formatHumanTag)
      : [];

    return `
      <article class="repdb-card" data-repdb-card="${esc(ex.id)}">
        <div class="repdb-card-media">
          ${renderExerciseImage(ex, repdbMap, { className: 'exercise-thumb', size: 'md' })}
        </div>

        <div class="repdb-card-body">
          <h3 class="repdb-card-title">${esc(ex.name)}</h3>

          <div class="repdb-tags">
            ${
              difficultyLabel
                ? `<span class="badge ${getDifficultyBadgeClass(ex.difficulty)}">${esc(difficultyLabel)}</span>`
                : ''
            }
            ${
              ex.isBodyweight
                ? '<span class="badge badge-primary">Bodyweight</span>'
                : ''
            }
            ${bodyPartLabel ? `<span class="badge badge-neutral">${esc(bodyPartLabel)}</span>` : ''}
            ${primaryMuscles
              .map((m) => `<span class="badge badge-neutral">${esc(m)}</span>`)
              .join('')}
          </div>

          <div class="repdb-card-actions">
            <button
              type="button"
              class="btn btn-ghost btn-sm"
              data-browser-action="inspect"
              data-repdb-id="${esc(ex.id)}"
              aria-label="Info about ${esc(ex.name)}"
            >${icon('info', 'icon-xs')} Info</button>
            <button
              type="button"
              class="btn btn-primary btn-sm"
              data-browser-action="add"
              data-repdb-id="${esc(ex.id)}"
              aria-label="Add ${esc(ex.name)} to ${esc(DAY_META[state.targetDayId]?.label || state.targetDayId)}"
            >${icon('plus', 'icon-xs')} Add</button>
          </div>
        </div>
      </article>
    `;
  }

  function renderResultsRegionHtml() {
    const totalMatches = filteredCache.length;
    const totalDataset = exercises.length;
    const shownList = filteredCache.slice(0, state.visibleCount);
    const remaining = Math.max(0, totalMatches - shownList.length);

    if (totalDataset === 0) {
      return `
        <div class="loading-state card">
          <p style="font-weight: 700; color: var(--text); margin-bottom: 0.35rem;">Loading exercise library...</p>
          <p style="margin: 0;">Fetching 708 illustrated exercises from RepDB.</p>
        </div>
      `;
    }

    const summaryText =
      totalMatches === totalDataset
        ? `Showing ${shownList.length} of ${totalDataset} exercises`
        : `Showing ${shownList.length} of ${totalMatches} matching exercises (${totalDataset} total)`;

    const clearBtnHtml = hasActiveFilters()
      ? `<button type="button" class="btn btn-ghost btn-sm" data-browser-action="clear-filters">${icon('x', 'icon-xs')} Clear Filters</button>`
      : '';

    if (totalMatches === 0) {
      return `
        <div class="section-header" style="margin-top: 0.5rem;">
          <span style="font-size: 0.86rem; font-weight: 600; color: var(--text-muted);">0 matching exercises</span>
          ${clearBtnHtml}
        </div>
        <div class="empty-state card">
          <p style="font-weight: 700; color: var(--text); margin-bottom: 0.35rem;">No exercises match your filters</p>
          <p style="margin-bottom: 1rem;">Try broadening your search term or resetting filters.</p>
          <button type="button" class="btn btn-secondary btn-sm" data-browser-action="clear-filters">
            ${icon('rotate-ccw', 'icon-xs')} Reset Filters
          </button>
        </div>
      `;
    }

    return `
      <div class="section-header" style="margin-top: 0.5rem;">
        <span style="font-size: 0.86rem; font-weight: 600; color: var(--text-muted);">${esc(summaryText)}</span>
        ${clearBtnHtml}
      </div>

      <div class="repdb-grid">
        ${shownList.map(renderCardHtml).join('')}
      </div>

      ${
        remaining > 0
          ? `<div style="display: flex; justify-content: center; margin-top: 1.25rem;">
              <button type="button" class="btn btn-secondary" data-browser-action="load-more">
                Load More (${remaining} remaining)
              </button>
            </div>`
          : ''
      }
    `;
  }

  function updateResultsRegion() {
    if (!hostContainer) return;
    const region = hostContainer.querySelector('[data-repdb-results]');
    if (!region) return;
    recomputeFiltered();
    region.innerHTML = renderResultsRegionHtml();
  }

  function renderToolbarHtml(isModal) {
    const dayOptionsHtml = DAY_IDS.map(
      (id) =>
        `<option value="${id}"${state.targetDayId === id ? ' selected' : ''}>${esc(getDayOptionLabel(id))}</option>`,
    ).join('');

    const bodyPartOptionsHtml = filterOptions.bodyParts
      .map(
        (bp) =>
          `<option value="${esc(bp)}"${state.bodyPart === bp ? ' selected' : ''}>${esc(formatHumanTag(bp))}</option>`,
      )
      .join('');

    const difficultyOptionsHtml = filterOptions.difficulties
      .map(
        (diff) =>
          `<option value="${esc(diff)}"${state.difficulty === diff ? ' selected' : ''}>${esc(formatHumanTag(diff))}</option>`,
      )
      .join('');

    const categoryOptionsHtml = filterOptions.categories
      .map(
        (cat) =>
          `<option value="${esc(cat)}"${state.category === cat ? ' selected' : ''}>${esc(formatHumanTag(cat))}</option>`,
      )
      .join('');

    return `
      <div class="repdb-toolbar card">
        <div class="form-grid">
          <div class="field">
            <label class="field-label" for="repdb-search-${isModal ? 'modal' : 'page'}">Search Exercises</label>
            <input
              id="repdb-search-${isModal ? 'modal' : 'page'}"
              type="search"
              class="input"
              placeholder="Search name, muscle, body part, or tag (e.g. squat, glutes, plank)..."
              value="${esc(state.query)}"
              data-browser-input="query"
            />
          </div>

          <div class="field">
            <label class="field-label" for="repdb-target-day-${isModal ? 'modal' : 'page'}">Add Exercise To</label>
            <select
              id="repdb-target-day-${isModal ? 'modal' : 'page'}"
              class="select"
              data-browser-input="targetDayId"
            >
              ${dayOptionsHtml}
            </select>
          </div>
        </div>

        <div class="repdb-filters">
          <select class="select" style="width: auto; flex: 1 1 150px;" data-browser-input="bodyPart" aria-label="Filter by body part">
            <option value="all"${state.bodyPart === 'all' ? ' selected' : ''}>All Body Parts</option>
            ${bodyPartOptionsHtml}
          </select>

          <select class="select" style="width: auto; flex: 1 1 140px;" data-browser-input="difficulty" aria-label="Filter by difficulty">
            <option value="all"${state.difficulty === 'all' ? ' selected' : ''}>All Difficulties</option>
            ${difficultyOptionsHtml}
          </select>

          <select class="select" style="width: auto; flex: 1 1 140px;" data-browser-input="category" aria-label="Filter by category">
            <option value="all"${state.category === 'all' ? ' selected' : ''}>All Categories</option>
            ${categoryOptionsHtml}
          </select>

          <button
            type="button"
            class="btn ${state.bodyweightOnly ? 'btn-primary' : 'btn-secondary'} btn-sm"
            data-browser-action="toggle-bodyweight"
            aria-pressed="${state.bodyweightOnly ? 'true' : 'false'}"
          >
            ${icon(state.bodyweightOnly ? 'check' : 'sparkles', 'icon-xs')} Bodyweight Only
          </button>
        </div>
      </div>
    `;
  }

  function handleContainerClick(event) {
    const backdrop = event.target.closest?.('[data-browser-backdrop]');
    if (backdrop && event.target === backdrop) {
      closeModal();
      return;
    }

    const actionEl = event.target.closest?.('[data-browser-action]');
    if (!actionEl) return;

    const action = actionEl.dataset.browserAction;

    if (action === 'close') {
      closeModal();
      return;
    }

    if (action === 'toggle-bodyweight') {
      state.bodyweightOnly = !state.bodyweightOnly;
      state.visibleCount = PAGE_SIZE;
      actionEl.setAttribute('aria-pressed', state.bodyweightOnly ? 'true' : 'false');
      actionEl.classList.toggle('btn-primary', state.bodyweightOnly);
      actionEl.classList.toggle('btn-secondary', !state.bodyweightOnly);
      actionEl.innerHTML = `${icon(state.bodyweightOnly ? 'check' : 'sparkles', 'icon-xs')} Bodyweight Only`;
      updateResultsRegion();
      return;
    }

    if (action === 'clear-filters') {
      state.query = '';
      state.bodyPart = 'all';
      state.difficulty = 'all';
      state.category = 'all';
      state.bodyweightOnly = false;
      state.visibleCount = PAGE_SIZE;
      renderShell();
      return;
    }

    if (action === 'load-more') {
      state.visibleCount += PAGE_SIZE;
      updateResultsRegion();
      return;
    }

    if (action === 'inspect') {
      const id = actionEl.dataset.repdbId;
      const ex = repdbMap.get(id);
      if (ex && typeof onInspectExercise === 'function') {
        onInspectExercise(ex);
      }
      return;
    }

    if (action === 'add') {
      const id = actionEl.dataset.repdbId;
      const ex = repdbMap.get(id);
      if (ex && typeof onAddExercise === 'function') {
        onAddExercise(ex, state.targetDayId);
        const origHtml = actionEl.innerHTML;
        actionEl.innerHTML = `${icon('check', 'icon-xs')} Added`;
        actionEl.classList.remove('btn-primary');
        actionEl.classList.add('btn-success');
        setTimeout(() => {
          if (actionEl.isConnected) {
            actionEl.innerHTML = origHtml;
            actionEl.classList.remove('btn-success');
            actionEl.classList.add('btn-primary');
          }
        }, 1200);
      }
    }
  }

  function handleContainerInput(event) {
    const inputEl = event.target.closest?.('[data-browser-input]');
    if (!inputEl) return;
    const field = inputEl.dataset.browserInput;

    if (field === 'query') {
      state.query = inputEl.value;
      state.visibleCount = PAGE_SIZE;
      if (searchTimer) clearTimeout(searchTimer);
      searchTimer = setTimeout(() => {
        updateResultsRegion();
      }, 60);
    }
  }

  function handleContainerChange(event) {
    const inputEl = event.target.closest?.('[data-browser-input]');
    if (!inputEl) return;
    const field = inputEl.dataset.browserInput;

    if (field === 'bodyPart' || field === 'difficulty' || field === 'category') {
      state[field] = inputEl.value;
      state.visibleCount = PAGE_SIZE;
      updateResultsRegion();
    } else if (field === 'targetDayId') {
      state.targetDayId = DAY_IDS.includes(inputEl.value) ? inputEl.value : 'mon';
    }
  }

  function detachListeners() {
    if (searchTimer) {
      clearTimeout(searchTimer);
      searchTimer = null;
    }
    if (hostContainer) {
      hostContainer.removeEventListener('click', handleContainerClick);
      hostContainer.removeEventListener('input', handleContainerInput);
      hostContainer.removeEventListener('change', handleContainerChange);
    }
    if (keydownHandler) {
      document.removeEventListener('keydown', keydownHandler);
      keydownHandler = null;
    }
  }

  function closeModal() {
    const cb = closeCallback;
    unmount();
    if (typeof cb === 'function') cb();
  }

  function renderShell() {
    if (!hostContainer) return;
    recomputeFiltered();

    if (state.mode === 'modal') {
      hostContainer.innerHTML = `
        <div
          class="modal-backdrop"
          data-browser-backdrop
          role="presentation"
        >
          <div
            class="modal-panel modal-lg"
            data-action="noop"
            role="dialog"
            aria-modal="true"
            aria-label="RepDB 708-Exercise Browser"
          >
            <div class="modal-header">
              <div>
                <h2 class="modal-title">Add from RepDB (${exercises.length || 708} Exercises)</h2>
                <p style="font-size: 0.82rem; color: var(--text-subtle); margin: 0.15rem 0 0;">
                  Filter by muscle, body part, difficulty, or bodyweight and click + Add.
                </p>
              </div>
              <button type="button" class="btn btn-ghost btn-icon" data-browser-action="close" aria-label="Close exercise browser">
                ${icon('x', 'icon-md')}
              </button>
            </div>

            <div class="modal-body">
              ${renderToolbarHtml(true)}
              <div data-repdb-results>
                ${renderResultsRegionHtml()}
              </div>
            </div>

            <div class="modal-footer" style="justify-content: space-between;">
              <a href="${esc(REPDB_ATTRIBUTION.url)}" target="_blank" rel="noopener noreferrer" style="display: inline-flex; align-items: center; gap: 0.3rem; font-size: 0.82rem;">
                ${esc(REPDB_ATTRIBUTION.text)} ${icon('external-link', 'icon-xs')}
              </a>
              <button type="button" class="btn btn-secondary" data-browser-action="close">Done</button>
            </div>
          </div>
        </div>
      `;
    } else {
      hostContainer.innerHTML = `
        <div class="stack-md">
          <header class="hero-card" data-day-type="cardio">
            <div class="hero-badges">
              <span class="badge badge-primary">${icon('book-open', 'icon-xs')} ${exercises.length || 708} Illustrated Exercises</span>
            </div>
            <h1 class="hero-title">Exercise Library</h1>
            <p class="hero-subtitle" style="margin-bottom: 0;">Explore all ${exercises.length || 708} RepDB movements with flat illustrations, instructions, and one-tap adding to any day.</p>
          </header>

          ${renderToolbarHtml(false)}

          <div data-repdb-results>
            ${renderResultsRegionHtml()}
          </div>
        </div>
      `;
    }
  }

  function unmount() {
    detachListeners();
    if (hostContainer && state.mode === 'modal') {
      hostContainer.innerHTML = '';
    }
    hostContainer = null;
    closeCallback = null;
  }

  return {
    setExercises(list, indexMap) {
      exercises = Array.isArray(list) ? list : [];
      repdbMap = indexMap instanceof Map ? indexMap : new Map(exercises.map((e) => [e.id, e]));
      filterOptions = getRepDBFilterOptions(exercises);
      recomputeFiltered();
      if (hostContainer) {
        renderShell();
      }
    },

    mount(container, { targetDayId = 'mon', plan = null, mode = 'page', onClose = null } = {}) {
      detachListeners();
      hostContainer = container;
      state.targetDayId = DAY_IDS.includes(targetDayId) ? targetDayId : 'mon';
      state.plan = plan;
      state.mode = mode;
      state.visibleCount = PAGE_SIZE;
      closeCallback = onClose;

      renderShell();

      hostContainer.addEventListener('click', handleContainerClick);
      hostContainer.addEventListener('input', handleContainerInput);
      hostContainer.addEventListener('change', handleContainerChange);

      if (mode === 'modal') {
        keydownHandler = (e) => {
          if (e.key === 'Escape') {
            closeModal();
          }
        };
        document.addEventListener('keydown', keydownHandler);
        const searchInput = hostContainer.querySelector('[data-browser-input="query"]');
        if (searchInput) {
          setTimeout(() => searchInput.focus(), 20);
        }
      }
    },

    setTargetDay(dayId, plan = state.plan) {
      state.targetDayId = DAY_IDS.includes(dayId) ? dayId : state.targetDayId;
      state.plan = plan;
      if (hostContainer) {
        const select = hostContainer.querySelector('[data-browser-input="targetDayId"]');
        if (select) {
          select.value = state.targetDayId;
        }
      }
    },

    unmount,
  };
}
