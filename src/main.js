import {
  DAY_IDS,
  DAY_META,
  createDefaultWeeklyPlan,
  getLocalDateKey,
  getTodayDayId,
} from './data/defaultPlan.js';
import {
  REPDB_ATTRIBUTION,
  buildRepDBIndex,
  loadRepDBExercises,
} from './data/repdbConfig.js';
import { icon } from './lib/icons.js';
import { applyProgressionAction } from './lib/progression.js';
import {
  computeStats,
  exportBackupJson,
  loadAppState,
  markDayCompleted,
  parseBackupJson,
  resetPlanToDefault,
  saveCompletions,
  savePlan,
  saveSettings,
  toggleDayCompletion,
} from './lib/storage.js';
import { esc } from './components/uiHelpers.js';
import { renderWeeklySchedule } from './components/WeeklySchedule.js';
import { renderDayOverview } from './components/DayOverview.js';
import { renderProgressionCard } from './components/ProgressionCard.js';
import {
  renderExerciseDetailModal,
  renderSettingsModal,
} from './components/Modals.js';
import { createGuidedPlayer } from './components/GuidedPlayer.js';
import { createQuickTimer } from './components/QuickTimer.js';
import { renderWorkoutDesigner } from './components/WorkoutDesigner.js';
import {
  buildWorkoutExerciseFromRepDB,
  createRepDBBrowser,
} from './components/RepDBBrowser.js';
import { renderCustomExerciseModal } from './components/CustomExerciseModal.js';

const NAV_ITEMS = [
  { id: 'schedule', label: 'Schedule', iconName: 'calendar' },
  { id: 'timer', label: 'Timer', iconName: 'timer' },
  { id: 'designer', label: 'Designer', iconName: 'sliders' },
  { id: 'library', label: 'Library', iconName: 'book-open' },
];

const NUMERIC_DAY_FIELDS = new Set([
  'estimatedMinutes',
  'sets',
  'workSec',
  'restSec',
  'restBetweenSetsSec',
  'warmupMinutes',
  'cooldownMinutes',
]);

/**
 * Resolves the local YYYY-MM-DD date key for a dayId ('mon'..'sun') within
 * the current Monday–Sunday week. Returns today's date key when dayId is today.
 */
function getDateKeyForCurrentWeekDay(dayId, todayDate = new Date()) {
  const today = todayDate instanceof Date ? todayDate : new Date(todayDate);
  const idx = DAY_IDS.indexOf(dayId);
  if (idx < 0) return getLocalDateKey(today);
  const offsetFromMonday = (today.getDay() + 6) % 7;
  const target = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate() - offsetFromMonday + idx,
  );
  return getLocalDateKey(target);
}

function getEffectiveTheme(pref) {
  if (pref === 'dark' || pref === 'light') return pref;
  if (typeof window !== 'undefined' && window.matchMedia) {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return 'light';
}

function applyThemeToDocument(themePref) {
  if (typeof document === 'undefined') return;
  const effective = getEffectiveTheme(themePref);
  const isDark = effective === 'dark';
  const root = document.documentElement;
  root.setAttribute('data-theme', effective);
  root.classList.toggle('dark', isDark);
  root.style.colorScheme = effective;
}

function initApp() {
  const appRoot = document.getElementById('app');
  if (!appRoot) return;

  const initialState = loadAppState();
  const todayDayId = getTodayDayId();

  const state = {
    plan: initialState.plan,
    completions: initialState.completions,
    settings: initialState.settings,
    activeView: 'schedule',
    selectedDayId: todayDayId,
    repdbExercises: [],
    repdbMap: new Map(),
    repdbLoaded: false,
    repdbError: null,
    activeModal: null, // null | { kind: 'settings' } | { kind: 'exercise', exercise } | { kind: 'custom-exercise', dayId }
    lastProgressionSnapshot: null,
  };

  applyThemeToDocument(state.settings.theme);

  // React to OS theme switches when theme preference is 'system'
  if (typeof window !== 'undefined' && window.matchMedia) {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const onSystemThemeChange = () => {
      if (state.settings.theme === 'system') {
        applyThemeToDocument('system');
        renderNavigation();
      }
    };
    if (typeof media.addEventListener === 'function') {
      media.addEventListener('change', onSystemThemeChange);
    }
  }

  // Mount persistent SPA shell skeleton
  appRoot.innerHTML = `
    <div class="app-shell">
      <header class="top-nav" id="top-nav"></header>
      <main class="container" id="main-content">
        <div id="view-schedule"></div>
        <div id="view-timer" hidden></div>
        <div id="view-designer" hidden></div>
        <div id="view-library" hidden></div>
      </main>
      <footer class="site-footer" id="site-footer"></footer>
      <nav class="bottom-nav" id="bottom-nav" aria-label="Primary navigation"></nav>
    </div>
    <div id="player-root"></div>
    <div id="browser-modal-root"></div>
    <div id="modal-root"></div>
    <div id="toast-root" class="toast-container" aria-live="polite" aria-atomic="true"></div>
  `;

  const topNavEl = document.getElementById('top-nav');
  const bottomNavEl = document.getElementById('bottom-nav');
  const footerEl = document.getElementById('site-footer');
  const viewEls = {
    schedule: document.getElementById('view-schedule'),
    timer: document.getElementById('view-timer'),
    designer: document.getElementById('view-designer'),
    library: document.getElementById('view-library'),
  };
  const playerRootEl = document.getElementById('player-root');
  const browserModalRootEl = document.getElementById('browser-modal-root');
  const modalRootEl = document.getElementById('modal-root');
  const toastRootEl = document.getElementById('toast-root');

  let toastIdCounter = 0;

  function showToast(message, { variant = 'default', actionLabel = '', actionName = '', duration = 3600 } = {}) {
    if (!toastRootEl) return;
    toastIdCounter += 1;
    const id = `toast-${toastIdCounter}`;
    const toast = document.createElement('div');
    toast.className = `toast${variant === 'success' ? ' toast-success' : variant === 'error' ? ' toast-error' : ''}`;
    toast.id = id;
    toast.innerHTML = `
      <span style="flex: 1;">${esc(message)}</span>
      ${
        actionLabel && actionName
          ? `<button type="button" class="btn btn-ghost btn-sm" data-action="${esc(actionName)}" data-toast-id="${id}">${esc(actionLabel)}</button>`
          : ''
      }
    `;
    toastRootEl.appendChild(toast);

    setTimeout(() => {
      toast.remove();
    }, duration);
  }

  function persistSettings(nextSettings) {
    state.settings = {
      theme: nextSettings?.theme || state.settings.theme || 'system',
      cues: {
        soundEnabled: nextSettings?.cues?.soundEnabled ?? state.settings.cues.soundEnabled,
        voiceEnabled: nextSettings?.cues?.voiceEnabled ?? state.settings.cues.voiceEnabled,
        wakeLockEnabled: nextSettings?.cues?.wakeLockEnabled ?? state.settings.cues.wakeLockEnabled,
      },
    };
    saveSettings(state.settings);
    applyThemeToDocument(state.settings.theme);
  }

  // Guided Workout Player (dedicated #player-root)
  const guidedPlayer = createGuidedPlayer({
    container: playerRootEl,
    onComplete(dayId, elapsedMinutes) {
      const targetDayId = DAY_IDS.includes(dayId) ? dayId : state.selectedDayId;
      const dateKey = getDateKeyForCurrentWeekDay(targetDayId);
      state.completions = markDayCompleted(
        state.completions,
        dateKey,
        targetDayId,
        elapsedMinutes,
      );
      saveCompletions(state.completions);
      renderScheduleView();
      const dayLabel = state.plan.days[targetDayId]?.label || targetDayId;
      showToast(`${dayLabel} logged complete! Great work.`, { variant: 'success' });
    },
    onClose() {
      renderScheduleView();
    },
    onSettingsChange(updatedSettings) {
      persistSettings(updatedSettings);
      renderNavigation();
    },
  });

  // Quick Standalone Clock Timer (mounted once in #view-timer to preserve running state)
  let quickTimerMounted = false;
  const quickTimer = createQuickTimer({
    container: viewEls.timer,
    getSettings: () => state.settings,
    onSettingsChange(updatedSettings) {
      persistSettings(updatedSettings);
      renderNavigation();
    },
  });

  function addRepDBExerciseToDay(repdbEx, targetDayId) {
    const dayId = DAY_IDS.includes(targetDayId) ? targetDayId : state.selectedDayId;
    const day = state.plan.days?.[dayId];
    if (!day) return;

    const newItem = buildWorkoutExerciseFromRepDB(repdbEx);
    day.exercises = [...(Array.isArray(day.exercises) ? day.exercises : []), newItem];
    state.plan.updatedAt = new Date().toISOString();
    savePlan(state.plan);

    if (state.activeView === 'designer') {
      renderDesignerView();
    }
    renderScheduleView();
    const dayLabel = day.shortLabel || DAY_META[dayId]?.shortLabel || dayId;
    showToast(`Added "${repdbEx.name}" to ${dayLabel}.`, { variant: 'success' });
  }

  function openExerciseDetail(repdbEx) {
    if (!repdbEx) return;
    state.activeModal = { kind: 'exercise', exercise: repdbEx };
    renderModal();
  }

  // Dedicated Library Tab RepDB Browser + Modal RepDB Browser for Designer
  const pageRepDBBrowser = createRepDBBrowser({
    onAddExercise: addRepDBExerciseToDay,
    onInspectExercise: openExerciseDetail,
  });
  let pageLibraryMounted = false;

  const modalRepDBBrowser = createRepDBBrowser({
    onAddExercise: addRepDBExerciseToDay,
    onInspectExercise: openExerciseDetail,
  });

  function renderFooter() {
    footerEl.innerHTML = `
      <div class="site-footer-inner">
        <span>My Workout Studio &bull; Local-first home workout planner &amp; interval timer</span>
        <a
          href="${esc(REPDB_ATTRIBUTION.url)}"
          target="_blank"
          rel="noopener noreferrer"
          style="display: inline-flex; align-items: center; gap: 0.3rem; font-weight: 600;"
        >
          ${esc(REPDB_ATTRIBUTION.text)}
          ${icon('external-link', 'icon-xs')}
        </a>
      </div>
    `;
  }

  function renderNavigation() {
    const effectiveTheme = getEffectiveTheme(state.settings.theme);
    const isDark = effectiveTheme === 'dark';

    topNavEl.innerHTML = `
      <div class="top-nav-inner">
        <button type="button" class="brand" data-action="nav-tab" data-view="schedule" aria-label="My Workout Studio Home">
          <span class="brand-mark" aria-hidden="true">${icon('dumbbell', 'icon-sm')}</span>
          <span style="text-align: left;">
            <span style="display: block; line-height: 1.15;">My Workout Studio</span>
            <span class="brand-sub">Weekly Planner &bull; Timer &bull; RepDB</span>
          </span>
        </button>

        <nav class="nav-tabs" aria-label="Desktop navigation">
          ${NAV_ITEMS.map(
            (item) => `
              <button
                type="button"
                class="nav-tab${state.activeView === item.id ? ' is-active' : ''}"
                data-action="nav-tab"
                data-view="${item.id}"
                aria-current="${state.activeView === item.id ? 'page' : 'false'}"
              >
                ${icon(item.iconName, 'icon-xs')}
                <span>${esc(item.label)}</span>
              </button>
            `,
          ).join('')}
        </nav>

        <div class="nav-actions">
          <button
            type="button"
            class="btn btn-ghost btn-icon"
            data-action="toggle-theme"
            title="Switch to ${isDark ? 'light' : 'dark'} theme"
            aria-label="Switch to ${isDark ? 'light' : 'dark'} theme"
          >
            ${icon(isDark ? 'sun' : 'moon', 'icon-sm')}
          </button>
          <button
            type="button"
            class="btn btn-ghost btn-icon"
            data-action="open-settings"
            title="Settings & Backup"
            aria-label="Open Settings and Backup"
          >
            ${icon('settings', 'icon-sm')}
          </button>
        </div>
      </div>
    `;

    bottomNavEl.innerHTML = NAV_ITEMS.map(
      (item) => `
        <button
          type="button"
          class="bottom-nav-item${state.activeView === item.id ? ' is-active' : ''}"
          data-action="nav-tab"
          data-view="${item.id}"
          aria-current="${state.activeView === item.id ? 'page' : 'false'}"
        >
          ${icon(item.iconName, 'icon-sm')}
          <span>${esc(item.label)}</span>
        </button>
      `,
    ).join('');
  }

  function renderScheduleView() {
    const currentTodayId = getTodayDayId();
    const stats = computeStats(state.completions);
    const dayPlan = state.plan.days?.[state.selectedDayId] || state.plan.days?.mon;
    const isToday = state.selectedDayId === currentTodayId;
    const isCompletedSelectedDay = isToday
      ? stats.isCompletedToday
      : stats.weekCompletedDayIds.includes(state.selectedDayId);

    const loadingBanner =
      !state.repdbLoaded && !state.repdbError
        ? `<div style="display: flex; align-items: center; gap: 0.5rem; font-size: 0.82rem; color: var(--text-subtle); margin-bottom: 0.75rem;">
            ${icon('refresh', 'icon-xs')}
            <span>Loading RepDB exercise illustrations...</span>
          </div>`
        : '';

    viewEls.schedule.innerHTML = `
      <div class="stack-md">
        ${loadingBanner}
        ${renderWeeklySchedule({
          plan: state.plan,
          selectedDayId: state.selectedDayId,
          todayDayId: currentTodayId,
          stats,
        })}
        ${renderDayOverview({
          dayPlan,
          isCompletedToday: isCompletedSelectedDay,
          isToday,
          repdbMap: state.repdbMap,
        })}
        ${renderProgressionCard({ plan: state.plan })}
      </div>
    `;
  }

  function renderDesignerView() {
    viewEls.designer.innerHTML = renderWorkoutDesigner({
      plan: state.plan,
      selectedDayId: state.selectedDayId,
      repdbMap: state.repdbMap,
    });
  }

  function ensureTimerMounted() {
    if (!quickTimerMounted) {
      quickTimer.mount(viewEls.timer);
      quickTimerMounted = true;
    }
  }

  function ensureLibraryMounted() {
    if (!pageLibraryMounted) {
      pageRepDBBrowser.mount(viewEls.library, {
        targetDayId: state.selectedDayId,
        plan: state.plan,
        mode: 'page',
      });
      pageLibraryMounted = true;
    } else {
      pageRepDBBrowser.setTargetDay(state.selectedDayId, state.plan);
    }
  }

  function setActiveView(viewId) {
    if (!viewEls[viewId]) return;
    state.activeView = viewId;

    for (const [key, el] of Object.entries(viewEls)) {
      el.hidden = key !== viewId;
    }

    renderNavigation();

    if (viewId === 'schedule') {
      renderScheduleView();
    } else if (viewId === 'timer') {
      ensureTimerMounted();
    } else if (viewId === 'designer') {
      renderDesignerView();
    } else if (viewId === 'library') {
      ensureLibraryMounted();
    }

    if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  function renderModal() {
    if (!state.activeModal) {
      modalRootEl.innerHTML = '';
      return;
    }

    if (state.activeModal.kind === 'settings') {
      const stats = computeStats(state.completions);
      modalRootEl.innerHTML = renderSettingsModal({
        settings: state.settings,
        stats,
      });
      return;
    }

    if (state.activeModal.kind === 'exercise') {
      modalRootEl.innerHTML = renderExerciseDetailModal(state.activeModal.exercise);
      return;
    }

    if (state.activeModal.kind === 'custom-exercise') {
      const dayId = state.activeModal.dayId || state.selectedDayId;
      const dayLabel = state.plan.days?.[dayId]?.label || DAY_META[dayId]?.label || dayId;
      modalRootEl.innerHTML = renderCustomExerciseModal({ dayLabel, dayId });
      const nameInput = document.getElementById('custom-ex-name');
      if (nameInput) {
        setTimeout(() => nameInput.focus(), 20);
      }
    }
  }

  function closeModal() {
    if (!state.activeModal) return;
    state.activeModal = null;
    renderModal();
  }

  function handleExportBackup() {
    const json = exportBackupJson({
      plan: state.plan,
      completions: state.completions,
      settings: state.settings,
    });
    const dateKey = getLocalDateKey(new Date());
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `my-workout-studio-backup-${dateKey}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast('Backup JSON downloaded.', { variant: 'success' });
  }

  async function handleImportBackupFile(file) {
    if (!file) return;
    try {
      const text = await file.text();
      const result = parseBackupJson(text);
      if (!result.ok) {
        showToast(`Import failed: ${result.error}`, { variant: 'error', duration: 5000 });
        return;
      }

      state.plan = result.data.plan;
      state.completions = result.data.completions;
      persistSettings(result.data.settings);
      savePlan(state.plan);
      saveCompletions(state.completions);

      closeModal();
      renderNavigation();
      renderScheduleView();
      if (state.activeView === 'designer') {
        renderDesignerView();
      }
      if (pageLibraryMounted) {
        pageRepDBBrowser.setTargetDay(state.selectedDayId, state.plan);
      }
      showToast('Backup restored successfully!', { variant: 'success' });
    } catch (err) {
      showToast(`Could not read backup file: ${err?.message || 'Unknown error'}`, {
        variant: 'error',
        duration: 5000,
      });
    }
  }

  // Unified click delegation across the SPA shell, modals, and toasts
  appRoot.addEventListener('click', (event) => {
    const actionEl = event.target.closest?.('[data-action]');
    if (!actionEl) return;

    const action = actionEl.dataset.action;
    if (action === 'noop' || action === 'toggle-setting') {
      return;
    }

    switch (action) {
      case 'nav-tab': {
        const nextView = actionEl.dataset.view;
        if (nextView) setActiveView(nextView);
        break;
      }

      case 'toggle-theme': {
        const effective = getEffectiveTheme(state.settings.theme);
        const nextTheme = effective === 'dark' ? 'light' : 'dark';
        persistSettings({ ...state.settings, theme: nextTheme });
        renderNavigation();
        if (state.activeModal?.kind === 'settings') {
          renderModal();
        }
        break;
      }

      case 'open-settings': {
        state.activeModal = { kind: 'settings' };
        renderModal();
        break;
      }

      case 'close-modal': {
        closeModal();
        break;
      }

      case 'set-theme': {
        const pref = actionEl.dataset.theme;
        if (pref === 'light' || pref === 'dark' || pref === 'system') {
          persistSettings({ ...state.settings, theme: pref });
          renderNavigation();
          if (state.activeModal?.kind === 'settings') {
            renderModal();
          }
        }
        break;
      }

      case 'export-backup': {
        handleExportBackup();
        break;
      }

      case 'reset-plan': {
        const ok =
          typeof window === 'undefined' ||
          window.confirm('Reset your entire 7-day workout plan back to the default low-impact routine?');
        if (!ok) break;
        state.plan = resetPlanToDefault();
        state.lastProgressionSnapshot = null;
        if (state.activeModal?.kind === 'settings') {
          closeModal();
        }
        renderScheduleView();
        if (state.activeView === 'designer') {
          renderDesignerView();
        }
        if (pageLibraryMounted) {
          pageRepDBBrowser.setTargetDay(state.selectedDayId, state.plan);
        }
        showToast('7-day plan reset to default.', { variant: 'success' });
        break;
      }

      case 'reset-day': {
        const dayId = actionEl.dataset.dayId || state.selectedDayId;
        if (!DAY_IDS.includes(dayId)) break;
        const freshDay = createDefaultWeeklyPlan().days[dayId];
        if (!freshDay) break;
        state.plan.days[dayId] = freshDay;
        state.plan.updatedAt = new Date().toISOString();
        savePlan(state.plan);
        renderDesignerView();
        renderScheduleView();
        showToast(`${freshDay.label} reset to default.`, { variant: 'success' });
        break;
      }

      case 'select-day': {
        const dayId = actionEl.dataset.dayId;
        if (DAY_IDS.includes(dayId)) {
          state.selectedDayId = dayId;
          if (state.activeView === 'designer') {
            renderDesignerView();
          } else {
            renderScheduleView();
          }
          if (pageLibraryMounted) {
            pageRepDBBrowser.setTargetDay(dayId, state.plan);
          }
        }
        break;
      }

      case 'edit-day': {
        const dayId = actionEl.dataset.dayId;
        if (DAY_IDS.includes(dayId)) {
          state.selectedDayId = dayId;
        }
        setActiveView('designer');
        break;
      }

      case 'toggle-complete': {
        const dayId = actionEl.dataset.dayId || state.selectedDayId;
        if (!DAY_IDS.includes(dayId)) break;
        const dateKey = getDateKeyForCurrentWeekDay(dayId);
        const dayPlan = state.plan.days?.[dayId];
        const wasDone = state.completions.some((entry) => entry.dateKey === dateKey);
        state.completions = toggleDayCompletion(
          state.completions,
          dateKey,
          dayId,
          dayPlan?.estimatedMinutes || 0,
        );
        saveCompletions(state.completions);
        renderScheduleView();
        showToast(
          wasDone
            ? `Unmarked ${dayPlan?.label || dayId}.`
            : `Marked ${dayPlan?.label || dayId} complete!`,
          { variant: wasDone ? 'default' : 'success' },
        );
        break;
      }

      case 'start-guided': {
        const dayId = actionEl.dataset.dayId || state.selectedDayId;
        const dayPlan = state.plan.days?.[dayId];
        if (dayPlan) {
          guidedPlayer.open(dayPlan, state.repdbMap, state.settings);
        }
        break;
      }

      case 'start-cardio-preset': {
        const dayId = actionEl.dataset.dayId || state.selectedDayId;
        const minutes = Math.max(5, Math.min(90, Number(actionEl.dataset.minutes) || 25));
        const dayPlan = state.plan.days?.[dayId];
        if (dayPlan) {
          guidedPlayer.open(dayPlan, state.repdbMap, state.settings, {
            cardioDurationSec: minutes * 60,
            minutes,
            autoStart: true,
          });
        }
        break;
      }

      case 'inspect-exercise': {
        const repdbId = actionEl.dataset.repdbId;
        const repdbEx = repdbId ? state.repdbMap.get(repdbId) : null;
        if (repdbEx) {
          openExerciseDetail(repdbEx);
        } else {
          showToast('Exercise details are still loading. Try again in a moment.');
        }
        break;
      }

      case 'level-up': {
        const progressionType = actionEl.dataset.progression;
        if (!progressionType) break;
        const previousPlan = structuredClone(state.plan);
        const { plan: updatedPlan, summary } = applyProgressionAction(
          state.plan,
          progressionType,
        );
        const didChange = updatedPlan.progressionLevel !== previousPlan.progressionLevel;
        state.plan = updatedPlan;
        savePlan(state.plan);
        renderScheduleView();
        if (state.activeView === 'designer') {
          renderDesignerView();
        }
        if (didChange) {
          state.lastProgressionSnapshot = previousPlan;
          showToast(summary, {
            variant: 'success',
            actionLabel: 'Undo',
            actionName: 'undo-progression',
            duration: 5500,
          });
        } else {
          showToast(summary);
        }
        break;
      }

      case 'undo-progression': {
        if (!state.lastProgressionSnapshot) break;
        state.plan = state.lastProgressionSnapshot;
        state.lastProgressionSnapshot = null;
        savePlan(state.plan);
        const toastId = actionEl.dataset.toastId;
        if (toastId) document.getElementById(toastId)?.remove();
        renderScheduleView();
        if (state.activeView === 'designer') {
          renderDesignerView();
        }
        showToast('Progression change undone.');
        break;
      }

      case 'open-repdb-browser': {
        const dayId = actionEl.dataset.dayId || state.selectedDayId;
        modalRepDBBrowser.mount(browserModalRootEl, {
          targetDayId: dayId,
          plan: state.plan,
          mode: 'modal',
          onClose() {
            if (state.activeView === 'designer') {
              renderDesignerView();
            }
          },
        });
        break;
      }

      case 'open-custom-exercise': {
        const dayId = actionEl.dataset.dayId || state.selectedDayId;
        state.activeModal = { kind: 'custom-exercise', dayId };
        renderModal();
        break;
      }

      case 'pick-custom-icon': {
        const chosenIcon = actionEl.dataset.icon;
        const hiddenInput = document.getElementById('custom-ex-icon-input');
        const picker = actionEl.closest('.icon-picker');
        if (chosenIcon && hiddenInput && picker) {
          hiddenInput.value = chosenIcon;
          picker.querySelectorAll('.icon-picker-btn').forEach((btn) => {
            const selected = btn === actionEl;
            btn.classList.toggle('is-selected', selected);
            btn.setAttribute('aria-pressed', selected ? 'true' : 'false');
          });
        }
        break;
      }

      case 'custom-duration-chip': {
        const sec = Number(actionEl.dataset.sec) || 0;
        const reps = actionEl.dataset.reps || '';
        const durInput = document.getElementById('custom-ex-duration');
        const repsInput = document.getElementById('custom-ex-reps');
        if (durInput && sec > 0) durInput.value = String(sec);
        if (repsInput && reps) repsInput.value = reps;
        break;
      }

      case 'move-exercise': {
        const dayId = actionEl.dataset.dayId || state.selectedDayId;
        const idx = Number(actionEl.dataset.index);
        const dir = Number(actionEl.dataset.dir);
        const day = state.plan.days?.[dayId];
        if (!day || !Array.isArray(day.exercises)) break;
        const nextIdx = idx + dir;
        if (idx < 0 || nextIdx < 0 || idx >= day.exercises.length || nextIdx >= day.exercises.length) {
          break;
        }
        const nextList = [...day.exercises];
        [nextList[idx], nextList[nextIdx]] = [nextList[nextIdx], nextList[idx]];
        day.exercises = nextList;
        state.plan.updatedAt = new Date().toISOString();
        savePlan(state.plan);
        renderDesignerView();
        break;
      }

      case 'delete-exercise': {
        const dayId = actionEl.dataset.dayId || state.selectedDayId;
        const idx = Number(actionEl.dataset.index);
        const day = state.plan.days?.[dayId];
        if (!day || !Array.isArray(day.exercises) || idx < 0 || idx >= day.exercises.length) {
          break;
        }
        const [removed] = day.exercises.splice(idx, 1);
        state.plan.updatedAt = new Date().toISOString();
        savePlan(state.plan);
        renderDesignerView();
        showToast(`Removed "${removed?.name || 'exercise'}".`);
        break;
      }

      case 'add-checklist-item': {
        const dayId = actionEl.dataset.dayId || state.selectedDayId;
        const listKey = actionEl.dataset.list;
        if (listKey !== 'warmupItems' && listKey !== 'cooldownItems') break;
        const day = state.plan.days?.[dayId];
        if (!day) break;

        const group = actionEl.closest(`[data-checklist-add-group="${listKey}"]`);
        const nameInput = group?.querySelector(`[data-checklist-new-name="${listKey}"]`);
        const notesInput = group?.querySelector(`[data-checklist-new-notes="${listKey}"]`);
        const name = String(nameInput?.value || '').trim();
        const notes = String(notesInput?.value || '').trim();
        if (!name) {
          nameInput?.focus();
          showToast('Enter a movement name first.', { variant: 'error' });
          break;
        }

        if (!Array.isArray(day[listKey])) day[listKey] = [];
        day[listKey].push({
          id: `${listKey === 'warmupItems' ? 'wu' : 'cd'}-${Date.now().toString(36)}`,
          name,
          notes,
        });
        state.plan.updatedAt = new Date().toISOString();
        savePlan(state.plan);
        renderDesignerView();
        showToast(`Added "${name}" to ${listKey === 'warmupItems' ? 'warm-up' : 'cool-down'}.`, {
          variant: 'success',
        });
        break;
      }

      case 'remove-checklist-item': {
        const dayId = actionEl.dataset.dayId || state.selectedDayId;
        const listKey = actionEl.dataset.list;
        const idx = Number(actionEl.dataset.index);
        if (listKey !== 'warmupItems' && listKey !== 'cooldownItems') break;
        const day = state.plan.days?.[dayId];
        if (!day || !Array.isArray(day[listKey]) || idx < 0 || idx >= day[listKey].length) {
          break;
        }
        day[listKey].splice(idx, 1);
        state.plan.updatedAt = new Date().toISOString();
        savePlan(state.plan);
        renderDesignerView();
        break;
      }

      default:
        break;
    }
  });

  // Live auto-save input delegation for Workout Designer (preserves input focus!)
  appRoot.addEventListener('input', (event) => {
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;

    if (target.dataset.designerDayField) {
      const dayId = target.dataset.dayId;
      const field = target.dataset.designerDayField;
      const day = state.plan.days?.[dayId];
      if (!day || field === 'type') return;
      if (NUMERIC_DAY_FIELDS.has(field)) {
        const num = Number(target.value);
        day[field] = Number.isFinite(num) && num >= 0 ? Math.round(num) : 0;
      } else {
        day[field] = target.value;
      }
      state.plan.updatedAt = new Date().toISOString();
      savePlan(state.plan);
      return;
    }

    if (target.dataset.designerExField) {
      const dayId = target.dataset.dayId;
      const idx = Number(target.dataset.index);
      const field = target.dataset.designerExField;
      const ex = state.plan.days?.[dayId]?.exercises?.[idx];
      if (!ex) return;
      if (field === 'durationSec') {
        const raw = target.value.trim();
        if (!raw || Number(raw) <= 0) {
          delete ex.durationSec;
        } else {
          ex.durationSec = Math.round(Number(raw));
        }
      } else {
        ex[field] = target.value;
      }
      state.plan.updatedAt = new Date().toISOString();
      savePlan(state.plan);
      return;
    }

    if (target.dataset.designerChecklistField) {
      const dayId = target.dataset.dayId;
      const listKey = target.dataset.list;
      const idx = Number(target.dataset.index);
      const field = target.dataset.designerChecklistField;
      const item = state.plan.days?.[dayId]?.[listKey]?.[idx];
      if (!item) return;
      item[field] = target.value;
      state.plan.updatedAt = new Date().toISOString();
      savePlan(state.plan);
    }
  });

  // Change events: Day Type dropdown, Settings checkboxes, Backup JSON import
  appRoot.addEventListener('change', (event) => {
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;

    if (target.id === 'import-backup-input' && target instanceof HTMLInputElement) {
      const file = target.files?.[0];
      if (file) {
        handleImportBackupFile(file);
      }
      target.value = '';
      return;
    }

    if (target.dataset.action === 'toggle-setting' && target instanceof HTMLInputElement) {
      const settingKey = target.dataset.setting;
      if (
        settingKey === 'soundEnabled' ||
        settingKey === 'voiceEnabled' ||
        settingKey === 'wakeLockEnabled'
      ) {
        persistSettings({
          ...state.settings,
          cues: {
            ...state.settings.cues,
            [settingKey]: target.checked,
          },
        });
      }
      return;
    }

    if (target.dataset.designerDayField === 'type') {
      const dayId = target.dataset.dayId;
      const day = state.plan.days?.[dayId];
      if (day && ['strength', 'cardio', 'recovery', 'rest'].includes(target.value)) {
        day.type = target.value;
        state.plan.updatedAt = new Date().toISOString();
        savePlan(state.plan);
        renderDesignerView();
      }
    }
  });

  // Submit handler for Custom Exercise Modal form
  appRoot.addEventListener('submit', (event) => {
    const form = event.target;
    if (!(form instanceof HTMLFormElement) || form.id !== 'custom-exercise-form') {
      return;
    }
    event.preventDefault();

    const dayId = form.dataset.dayId || state.selectedDayId;
    const day = state.plan.days?.[dayId];
    if (!day) return;

    const fd = new FormData(form);
    const name = String(fd.get('name') || '').trim();
    if (!name) {
      showToast('Please enter an exercise name.', { variant: 'error' });
      return;
    }

    const customIcon = String(fd.get('customIcon') || 'footprints').trim() || 'footprints';
    const targetReps = String(fd.get('targetReps') || '').trim();
    const rawDuration = String(fd.get('durationSec') || '').trim();
    const durationSec = rawDuration && Number(rawDuration) > 0 ? Math.round(Number(rawDuration)) : undefined;
    const tempo = String(fd.get('tempo') || '').trim();
    const notes = String(fd.get('notes') || '').trim();

    const newExercise = {
      id: `ex-custom-${Date.now().toString(36)}`,
      name,
      customIcon,
      targetReps: targetReps || (durationSec ? `${durationSec}s` : '10–12 reps'),
      tempo,
      notes,
    };
    if (durationSec) {
      newExercise.durationSec = durationSec;
    }

    day.exercises = [...(Array.isArray(day.exercises) ? day.exercises : []), newExercise];
    state.plan.updatedAt = new Date().toISOString();
    savePlan(state.plan);

    closeModal();
    if (state.activeView === 'designer') {
      renderDesignerView();
    }
    renderScheduleView();
    showToast(`Added "${name}" to ${day.label || dayId}.`, { variant: 'success' });
  });

  // Allow Enter key inside checklist "New item" inputs to add immediately
  appRoot.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter') return;
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;
    if (target.dataset.checklistNewName || target.dataset.checklistNewNotes) {
      event.preventDefault();
      const group = target.closest('[data-checklist-add-group]');
      const addBtn = group?.querySelector('[data-action="add-checklist-item"]');
      addBtn?.click();
    }
  });

  // Escape key closes active modal (when GuidedPlayer is not open)
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && state.activeModal && !guidedPlayer.isOpen()) {
      closeModal();
    }
  });

  // Initial synchronous render (immediate first paint before RepDB JSON finishes loading)
  renderFooter();
  renderNavigation();
  renderScheduleView();

  // Async load all 708 RepDB exercises & hydrate illustrations/library
  loadRepDBExercises()
    .then((list) => {
      state.repdbExercises = list;
      state.repdbMap = buildRepDBIndex(list);
      state.repdbLoaded = true;
      pageRepDBBrowser.setExercises(list, state.repdbMap);
      modalRepDBBrowser.setExercises(list, state.repdbMap);

      renderScheduleView();
      if (state.activeView === 'designer') {
        renderDesignerView();
      }
    })
    .catch((err) => {
      state.repdbError = err?.message || 'Failed to load RepDB dataset';
      renderScheduleView();
      showToast('Could not load RepDB exercise catalog.', { variant: 'error' });
    });
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initApp, { once: true });
  } else {
    initApp();
  }
}
