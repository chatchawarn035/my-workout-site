import { icon } from '../lib/icons.js';
import {
  buildGuidedSteps,
  calculateTotalDuration,
  formatTime,
} from '../lib/timerEngine.js';
import {
  isWakeLockSupported,
  playComplete,
  playGo,
  playRest,
  playTick,
  releaseWakeLock,
  requestWakeLock,
  speakCue,
  stopSpeech,
  unlockAudio,
} from '../lib/audioCues.js';
import { esc, renderExerciseImage } from './uiHelpers.js';

const RING_RADIUS = 96;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

const PHASE_META = {
  warmup: {
    label: 'WARM-UP',
    badgeClass: 'badge-warmup',
    tone: 'warmup',
  },
  work: {
    label: 'WORK',
    badgeClass: 'badge-work',
    tone: 'work',
  },
  cardio: {
    label: 'CARDIO',
    badgeClass: 'badge-cardio',
    tone: 'cardio',
  },
  rest: {
    label: 'REST',
    badgeClass: 'badge-rest',
    tone: 'rest',
  },
  'set-rest': {
    label: 'SET REST',
    badgeClass: 'badge-rest',
    tone: 'set-rest',
  },
  cooldown: {
    label: 'COOL-DOWN',
    badgeClass: 'badge-cooldown',
    tone: 'cooldown',
  },
  complete: {
    label: 'COMPLETE',
    badgeClass: 'badge-success',
    tone: 'complete',
  },
};

function clamp(val, min, max) {
  return Math.min(max, Math.max(min, val));
}

function extractCues(settings) {
  const src = settings?.cues || settings || {};
  return {
    soundEnabled: src.soundEnabled !== false,
    voiceEnabled: src.voiceEnabled !== false,
    wakeLockEnabled: src.wakeLockEnabled !== false,
  };
}

function formatDurationBadge(totalSec) {
  const sec = Math.max(0, Math.round(totalSec || 0));
  if (sec < 60) return `${sec}s`;
  const mins = Math.floor(sec / 60);
  const rem = sec % 60;
  return rem === 0 ? `${mins} min` : `${mins}m ${rem}s`;
}

/**
 * Creates the full-screen Guided Workout Player controller.
 *
 * @param {{
 *   container: HTMLElement | null,
 *   onComplete?: (dayId: string, elapsedMinutes: number) => void,
 *   onClose?: () => void,
 *   onSettingsChange?: (updatedSettings: object) => void,
 * }} options
 * @returns {{
 *   open: (dayPlan: object, repdbMap: Map | object, settings?: object, initialOverrides?: object) => void,
 *   close: () => void,
 *   isOpen: () => boolean,
 * }}
 */
export function createGuidedPlayer({
  container,
  onComplete,
  onClose,
  onSettingsChange,
} = {}) {
  let openState = false;
  let stage = 'ready'; // 'ready' | 'active' | 'complete'
  let dayPlan = null;
  let repdbMap = null;
  let currentSettings = null;
  let cues = extractCues();

  let overrides = {
    sets: 3,
    workSec: 45,
    restSec: 15,
    restBetweenSetsSec: 45,
    warmupMinutes: 4,
    cooldownMinutes: 2,
    cardioMinutes: 25,
  };

  let steps = [];
  let stepIndex = 0;
  let stepDurationSec = 0;
  let remainingSec = 0;
  let stepDeadlineMs = 0;
  let paused = false;
  let lastBeepSec = null;
  let confirmingExit = false;
  let wakeLockActive = false;
  let checkedItems = new Set();

  let workoutStartedAtMs = 0;
  let pauseStartedAtMs = 0;
  let pausedAccumMs = 0;
  let finalElapsedSec = 0;
  let completedCallbackFired = false;

  let tickTimerId = null;
  let prevBodyOverflow = '';

  function clearTickTimer() {
    if (tickTimerId !== null) {
      clearInterval(tickTimerId);
      tickTimerId = null;
    }
  }

  function buildOverridesForEngine() {
    if (!dayPlan) return {};
    if (dayPlan.type === 'strength') {
      return {
        sets: overrides.sets,
        workSec: overrides.workSec,
        restSec: overrides.restSec,
        restBetweenSetsSec: overrides.restBetweenSetsSec,
        warmupMinutes: overrides.warmupMinutes,
        cooldownMinutes: overrides.cooldownMinutes,
      };
    }
    if (dayPlan.type === 'cardio') {
      return {
        cardioDurationSec: Math.max(60, Math.round(overrides.cardioMinutes * 60)),
        warmupMinutes: overrides.warmupMinutes,
        cooldownMinutes: overrides.cooldownMinutes,
      };
    }
    return {
      warmupMinutes: overrides.warmupMinutes,
      cooldownMinutes: overrides.cooldownMinutes,
    };
  }

  function getActiveElapsedMs() {
    if (!workoutStartedAtMs) return 0;
    const now = Date.now();
    const extraPause = paused && pauseStartedAtMs ? now - pauseStartedAtMs : 0;
    return Math.max(0, now - workoutStartedAtMs - pausedAccumMs - extraPause);
  }

  function syncSettingsOut() {
    if (!onSettingsChange) return;
    const next = currentSettings
      ? { ...currentSettings, cues: { ...cues } }
      : { cues: { ...cues } };
    currentSettings = next;
    onSettingsChange(next);
  }

  async function syncWakeLock(shouldHold) {
    if (!shouldHold || !cues.wakeLockEnabled || !isWakeLockSupported()) {
      await releaseWakeLock();
      wakeLockActive = false;
      updateWakeLockIndicator();
      return;
    }
    const acquired = await requestWakeLock();
    wakeLockActive = Boolean(acquired);
    updateWakeLockIndicator();
  }

  function updateWakeLockIndicator() {
    if (!container || !openState) return;
    const el = container.querySelector('[data-role="wakelock-btn"]');
    if (!el) return;
    const active = wakeLockActive && cues.wakeLockEnabled;
    el.classList.toggle('btn-success', active);
    el.classList.toggle('btn-ghost', !active);
    el.setAttribute('aria-pressed', String(cues.wakeLockEnabled));
    el.title = !isWakeLockSupported()
      ? 'Screen Wake Lock not supported in this browser'
      : active
        ? 'Screen Wake Lock active'
        : cues.wakeLockEnabled
          ? 'Keep Screen Awake enabled'
          : 'Keep Screen Awake off';
  }

  function triggerStepCue(step) {
    if (!step) return;

    if (step.kind === 'work' || step.kind === 'cardio') {
      if (cues.soundEnabled) playGo();
      const name = step.exercise?.name || step.title || 'Go';
      const reps = step.exercise?.targetReps ? `, ${step.exercise.targetReps}` : '';
      speakCue(`${name}${reps}`, cues.voiceEnabled);
      return;
    }

    if (step.kind === 'rest' || step.kind === 'set-rest') {
      if (cues.soundEnabled) playRest();
      const nextName = step.nextExercise?.name;
      const line = nextName ? `Rest. Next up: ${nextName}` : 'Rest.';
      speakCue(line, cues.voiceEnabled);
      return;
    }

    if (step.kind === 'warmup') {
      if (cues.soundEnabled) playGo();
      speakCue('Warm up. Take it smooth and steady.', cues.voiceEnabled);
      return;
    }

    if (step.kind === 'cooldown') {
      if (cues.soundEnabled) playRest();
      speakCue('Cool down and stretch', cues.voiceEnabled);
      return;
    }

    if (step.kind === 'complete') {
      if (cues.soundEnabled) playComplete();
      speakCue('Workout complete! Great job!', cues.voiceEnabled);
    }
  }

  function enterComplete() {
    clearTickTimer();
    stage = 'complete';
    paused = false;
    confirmingExit = false;
    finalElapsedSec = Math.max(1, Math.round(getActiveElapsedMs() / 1000));
    const elapsedMinutes = Math.max(1, Math.round(finalElapsedSec / 60));

    syncWakeLock(false);
    triggerStepCue({ kind: 'complete' });

    if (!completedCallbackFired && dayPlan?.id) {
      completedCallbackFired = true;
      try {
        onComplete?.(dayPlan.id, elapsedMinutes);
      } catch {
        // Guard completion UI against callback errors
      }
    }

    render();
  }

  function enterStep(index, { playCue = true } = {}) {
    if (!steps.length || index >= steps.length) {
      enterComplete();
      return;
    }

    const bounded = clamp(index, 0, steps.length - 1);
    const step = steps[bounded];
    if (!step || step.kind === 'complete') {
      stepIndex = bounded;
      enterComplete();
      return;
    }

    stepIndex = bounded;
    stepDurationSec = Math.max(1, Number(step.durationSec) || 1);
    remainingSec = stepDurationSec;
    lastBeepSec = null;
    confirmingExit = false;

    if (!paused) {
      stepDeadlineMs = Date.now() + stepDurationSec * 1000;
    }

    if (playCue && !paused) {
      triggerStepCue(step);
    }

    render();
    updateLiveTimerDOM();
  }

  function computeOverallProgressPct() {
    const timedSteps = steps.filter((s) => s.kind !== 'complete');
    const total = timedSteps.length;
    if (total === 0) return 100;
    if (stage === 'complete') return 100;

    const currentFrac =
      stepDurationSec > 0 ? clamp(1 - remainingSec / stepDurationSec, 0, 1) : 0;
    const completed = clamp(stepIndex, 0, total);
    return clamp(((completed + currentFrac) / total) * 100, 0, 100);
  }

  function updateLiveTimerDOM() {
    if (!container || !openState || stage !== 'active') return;

    const displaySec = Math.max(0, Math.ceil(remainingSec));
    const digitsEl = container.querySelector('[data-role="timer-digits"]');
    if (digitsEl) {
      digitsEl.textContent = formatTime(displaySec);
    }

    const ringEl = container.querySelector('[data-role="ring-progress"]');
    if (ringEl) {
      const ratio = stepDurationSec > 0 ? clamp(remainingSec / stepDurationSec, 0, 1) : 0;
      const dashOffset = RING_CIRCUMFERENCE * (1 - ratio);
      ringEl.setAttribute('stroke-dashoffset', dashOffset.toFixed(2));
    }

    const progressEl = container.querySelector('[data-role="overall-progress"]');
    if (progressEl) {
      const pct = computeOverallProgressPct();
      progressEl.style.width = `${pct.toFixed(2)}%`;
      const track = progressEl.parentElement;
      if (track) track.setAttribute('aria-valuenow', String(Math.round(pct)));
    }
  }

  function onTick() {
    if (!openState || stage !== 'active' || paused) return;

    const msLeft = Math.max(0, stepDeadlineMs - Date.now());
    remainingSec = msLeft / 1000;
    const displaySec = Math.ceil(remainingSec);

    if (displaySec >= 1 && displaySec <= 3 && displaySec !== lastBeepSec) {
      lastBeepSec = displaySec;
      if (cues.soundEnabled) playTick();
    }

    updateLiveTimerDOM();

    if (msLeft <= 0) {
      enterStep(stepIndex + 1, { playCue: true });
    }
  }

  function startWorkout() {
    unlockAudio();
    steps = buildGuidedSteps(dayPlan, buildOverridesForEngine());
    stage = 'active';
    paused = false;
    confirmingExit = false;
    checkedItems = new Set();
    workoutStartedAtMs = Date.now();
    pauseStartedAtMs = 0;
    pausedAccumMs = 0;
    finalElapsedSec = 0;
    completedCallbackFired = false;

    syncWakeLock(true);
    clearTickTimer();
    tickTimerId = setInterval(onTick, 200);
    enterStep(0, { playCue: true });
  }

  function togglePause() {
    if (stage !== 'active') return;
    unlockAudio();

    if (!paused) {
      const msLeft = Math.max(0, stepDeadlineMs - Date.now());
      remainingSec = msLeft / 1000;
      paused = true;
      pauseStartedAtMs = Date.now();
      render();
      updateLiveTimerDOM();
    } else {
      if (pauseStartedAtMs) {
        pausedAccumMs += Date.now() - pauseStartedAtMs;
        pauseStartedAtMs = 0;
      }
      stepDeadlineMs = Date.now() + remainingSec * 1000;
      paused = false;
      confirmingExit = false;
      syncWakeLock(true);
      render();
      updateLiveTimerDOM();
    }
  }

  function addSeconds(deltaSec) {
    if (stage !== 'active') return;
    stepDurationSec = Math.max(1, stepDurationSec + deltaSec);
    remainingSec = Math.max(1, remainingSec + deltaSec);
    if (!paused) {
      stepDeadlineMs = Date.now() + remainingSec * 1000;
    }
    if (Math.ceil(remainingSec) > 3) {
      lastBeepSec = null;
    }
    updateLiveTimerDOM();
  }

  function requestClose() {
    if (!openState) return;
    if (stage === 'active' && !confirmingExit) {
      confirmingExit = true;
      if (!paused) {
        const msLeft = Math.max(0, stepDeadlineMs - Date.now());
        remainingSec = msLeft / 1000;
        paused = true;
        pauseStartedAtMs = Date.now();
      }
      render();
      updateLiveTimerDOM();
      return;
    }
    close();
  }

  function handleKeyDown(event) {
    if (!openState) return;
    const tag = event.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    if (event.code === 'Space') {
      event.preventDefault();
      if (stage === 'ready') {
        startWorkout();
      } else if (stage === 'active') {
        togglePause();
      }
    } else if (event.key === 'ArrowRight' && stage === 'active') {
      event.preventDefault();
      enterStep(stepIndex + 1, { playCue: true });
    } else if (event.key === 'ArrowLeft' && stage === 'active') {
      event.preventDefault();
      if (stepIndex > 0) enterStep(stepIndex - 1, { playCue: true });
    } else if (event.key === 'Escape') {
      event.preventDefault();
      requestClose();
    }
  }

  function renderStepper(field, label, value, unit, min, max, step = 1) {
    return `
      <div class="field">
        <span class="field-label">${esc(label)}</span>
        <div class="stepper" style="justify-content: space-between;">
          <button
            type="button"
            class="btn btn-secondary btn-icon btn-sm"
            data-player-action="adjust"
            data-field="${esc(field)}"
            data-delta="${-step}"
            data-min="${min}"
            data-max="${max}"
            ${value <= min ? 'disabled' : ''}
            aria-label="Decrease ${esc(label)}"
          >&minus;</button>
          <span class="stepper-val">${esc(value)}${esc(unit)}</span>
          <button
            type="button"
            class="btn btn-secondary btn-icon btn-sm"
            data-player-action="adjust"
            data-field="${esc(field)}"
            data-delta="${step}"
            data-min="${min}"
            data-max="${max}"
            ${value >= max ? 'disabled' : ''}
            aria-label="Increase ${esc(label)}"
          >+</button>
        </div>
      </div>
    `;
  }

  function renderCueTogglePills() {
    const wakeSupported = isWakeLockSupported();
    return `
      <div class="cue-toggles">
        <button
          type="button"
          class="btn btn-sm btn-pill ${cues.soundEnabled ? 'btn-success' : 'btn-secondary'}"
          data-player-action="toggle-sound"
          aria-pressed="${cues.soundEnabled}"
        >
          ${icon(cues.soundEnabled ? 'volume' : 'volume-x')}
          <span>Sound ${cues.soundEnabled ? 'On' : 'Off'}</span>
        </button>
        <button
          type="button"
          class="btn btn-sm btn-pill ${cues.voiceEnabled ? 'btn-success' : 'btn-secondary'}"
          data-player-action="toggle-voice"
          aria-pressed="${cues.voiceEnabled}"
        >
          ${icon(cues.voiceEnabled ? 'mic' : 'mic-off')}
          <span>Voice ${cues.voiceEnabled ? 'On' : 'Off'}</span>
        </button>
        <button
          type="button"
          class="btn btn-sm btn-pill ${cues.wakeLockEnabled && wakeSupported ? 'btn-success' : 'btn-secondary'}"
          data-player-action="toggle-wakelock"
          data-role="wakelock-btn"
          aria-pressed="${cues.wakeLockEnabled}"
          ${!wakeSupported ? 'disabled title="Screen Wake Lock not supported in this browser"' : ''}
        >
          ${icon('lock')}
          <span>${wakeSupported ? (cues.wakeLockEnabled ? 'Screen Awake' : 'Awake Off') : 'Awake N/A'}</span>
        </button>
      </div>
    `;
  }

  function renderReadyScreen() {
    const previewSteps = buildGuidedSteps(dayPlan, buildOverridesForEngine());
    const totalSec = calculateTotalDuration(previewSteps);
    const exerciseCount = Array.isArray(dayPlan.exercises) ? dayPlan.exercises.length : 0;

    let controlsHtml = '';
    if (dayPlan.type === 'strength') {
      controlsHtml = `
        <div class="timer-config-grid">
          ${renderStepper('sets', 'Sets', overrides.sets, '', 2, 5, 1)}
          ${renderStepper('workSec', 'Work', overrides.workSec, 's', 15, 90, 5)}
          ${renderStepper('restSec', 'Rest', overrides.restSec, 's', 10, 60, 5)}
          ${renderStepper('warmupMinutes', 'Warm-up', overrides.warmupMinutes, 'm', 0, 10, 1)}
          ${renderStepper('cooldownMinutes', 'Cool-down', overrides.cooldownMinutes, 'm', 0, 10, 1)}
        </div>
      `;
    } else if (dayPlan.type === 'cardio') {
      const quickMins = [20, 25, 30];
      controlsHtml = `
        <div style="margin-top: 1rem;">
          <div class="field-label" style="margin-bottom: 0.5rem;">Quick Session Length</div>
          <div class="preset-chips" style="margin-bottom: 0.75rem;">
            ${quickMins
              .map((m) => {
                const active = overrides.cardioMinutes === m;
                return `
                  <button
                    type="button"
                    class="preset-chip ${active ? 'is-active' : ''}"
                    data-player-action="set-cardio-min"
                    data-minutes="${m}"
                    aria-pressed="${active}"
                    style="${active ? 'border-color: var(--primary); background: var(--primary-soft); color: var(--primary);' : ''}"
                  >${icon('footprints')} ${m} min</button>
                `;
              })
              .join('')}
          </div>
          <div class="timer-config-grid">
            ${renderStepper('cardioMinutes', 'Custom Minutes', overrides.cardioMinutes, 'm', 5, 90, 1)}
            ${renderStepper('cooldownMinutes', 'Cool-down', overrides.cooldownMinutes, 'm', 0, 10, 1)}
          </div>
        </div>
      `;
    } else {
      controlsHtml = `
        <div class="timer-config-grid">
          ${renderStepper('warmupMinutes', 'Warm-up', overrides.warmupMinutes, 'm', 0, 10, 1)}
          ${renderStepper('cooldownMinutes', 'Cool-down', overrides.cooldownMinutes, 'm', 0, 10, 1)}
        </div>
      `;
    }

    const breakdownParts = [];
    if (dayPlan.type === 'strength') {
      breakdownParts.push(`${overrides.sets} sets × ${exerciseCount} exercises`);
      breakdownParts.push(`${overrides.workSec}s work / ${overrides.restSec}s rest`);
    } else if (exerciseCount > 0) {
      breakdownParts.push(
        `${exerciseCount} guided ${exerciseCount === 1 ? 'activity' : 'activities'}`,
      );
    }
    if (overrides.warmupMinutes > 0) breakdownParts.push(`${overrides.warmupMinutes}m warm-up`);
    if (overrides.cooldownMinutes > 0) breakdownParts.push(`${overrides.cooldownMinutes}m cool-down`);

    return `
      <div
        class="player-overlay"
        data-phase="${dayPlan.type === 'strength' ? 'work' : 'cardio'}"
        role="dialog"
        aria-modal="true"
        aria-label="Ready to start ${esc(dayPlan.title)}"
      >
        <header class="player-top">
          <div style="display: flex; align-items: center; gap: 0.6rem; flex-wrap: wrap;">
            <span class="badge ${dayPlan.type === 'strength' ? 'badge-strength' : 'badge-cardio'}">${esc(dayPlan.label || 'Workout')}</span>
            <span style="font-size: 0.85rem; color: var(--text-muted); font-weight: 600;">Pre-Start Setup</span>
          </div>
          <button type="button" class="btn btn-ghost btn-icon" data-player-action="close" aria-label="Close player">
            ${icon('x')}
          </button>
        </header>

        <main class="player-stage">
          <div class="player-ready">
            <h2 style="font-size: clamp(1.3rem, 3.5vw, 1.65rem); font-weight: 800; margin: 0 0 0.25rem; letter-spacing: -0.02em;">
              ${esc(dayPlan.title)}
            </h2>
            ${
              dayPlan.subtitle
                ? `<p style="margin: 0 0 1rem; font-size: 0.9rem; color: var(--text-muted);">${esc(dayPlan.subtitle)}</p>`
                : ''
            }

            <div style="background: var(--surface-muted); border: 1px solid var(--border); border-radius: var(--radius-md); padding: 0.85rem 1rem; margin-bottom: 1rem;">
              <div style="display: flex; align-items: center; gap: 0.5rem; font-size: 1.25rem; font-weight: 800; font-variant-numeric: tabular-nums;">
                ${icon('clock')}
                <span>${esc(formatDurationBadge(totalSec))}</span>
                <span style="font-size: 0.88rem; font-weight: 600; color: var(--text-muted);">(${formatTime(totalSec)})</span>
              </div>
              <div style="font-size: 0.82rem; color: var(--text-muted); margin-top: 0.25rem;">
                ${esc(breakdownParts.join(' • '))}
              </div>
            </div>

            ${controlsHtml}
            ${renderCueTogglePills()}

            <div style="margin-top: 1.25rem; display: flex; gap: 0.65rem; flex-wrap: wrap;">
              <button
                type="button"
                class="btn btn-primary btn-lg"
                data-player-action="start-now"
                style="flex: 1; min-width: 200px;"
              >
                ${icon('play')}
                <span>Start Now</span>
              </button>
            </div>
          </div>
        </main>
      </div>
    `;
  }

  function renderChecklistPanel(step) {
    const items = Array.isArray(step.checklist) ? step.checklist : [];
    const isWarmup = step.kind === 'warmup';
    const skipLabel = isWarmup ? 'Skip to Circuit' : 'Finish Workout';

    return `
      <div class="checklist-box" style="width: 100%; max-width: 560px; text-align: left;">
        <div style="display: flex; align-items: center; justify-content: space-between; gap: 0.75rem; margin-bottom: 0.75rem; flex-wrap: wrap;">
          <div>
            <h3 style="margin: 0; font-size: 1.05rem; font-weight: 800;">
              ${esc(step.title || (isWarmup ? 'Warm-Up Checklist' : 'Cool-Down Stretches'))}
            </h3>
            ${
              step.subtitle
                ? `<p style="margin: 0.15rem 0 0; font-size: 0.83rem; color: var(--text-muted);">${esc(step.subtitle)}</p>`
                : ''
            }
          </div>
          <button type="button" class="btn btn-secondary btn-sm" data-player-action="next">
            <span>${esc(skipLabel)}</span>
            ${icon('chevron-right')}
          </button>
        </div>

        ${
          items.length > 0
            ? `
          <ul class="checklist-list">
            ${items
              .map((item) => {
                const checked = checkedItems.has(item.id);
                return `
                  <li
                    class="checklist-item ${checked ? 'is-checked' : ''}"
                    data-player-action="toggle-check"
                    data-item-id="${esc(item.id)}"
                    role="checkbox"
                    aria-checked="${checked}"
                    tabindex="0"
                    style="cursor: pointer;"
                  >
                    <input
                      type="checkbox"
                      ${checked ? 'checked' : ''}
                      aria-hidden="true"
                      tabindex="-1"
                      style="pointer-events: none;"
                    />
                    ${renderExerciseImage(item, repdbMap, { size: 'sm' })}
                    <div style="min-width: 0; flex: 1;">
                      <div class="checklist-item-name">${esc(item.name)}</div>
                      ${item.notes ? `<div class="checklist-item-notes">${esc(item.notes)}</div>` : ''}
                    </div>
                  </li>
                `;
              })
              .join('')}
          </ul>
        `
            : `<p style="margin: 0; font-size: 0.9rem; color: var(--text-muted);">${isWarmup ? 'Move gently and warm up your joints.' : 'Take slow deep breaths and stretch major muscles.'}</p>`
        }
      </div>
    `;
  }

  function renderWorkPanel(step) {
    const ex = step.exercise || { name: step.title };
    return `
      <div class="player-visual-row">
        ${renderExerciseImage(ex, repdbMap, { size: 'lg' })}
        <div class="player-exercise-info">
          <h2 class="player-exercise-name">${esc(ex.name || step.title)}</h2>
          <div class="player-exercise-cues">
            ${ex.targetReps ? `<span class="badge badge-strength">${icon('flame')} ${esc(ex.targetReps)}</span>` : ''}
            ${ex.tempo ? `<span class="badge badge-neutral">${icon('clock')} ${esc(ex.tempo)}</span>` : ''}
          </div>
          ${
            ex.notes
              ? `<p style="margin: 0; font-size: 0.92rem; color: var(--text-muted); line-height: 1.5;">${esc(ex.notes)}</p>`
              : ''
          }
          ${
            step.nextExercise
              ? `<div style="margin-top: 0.75rem; font-size: 0.82rem; color: var(--text-subtle);">Next up: <strong style="color: var(--text);">${esc(step.nextExercise.name)}</strong></div>`
              : ''
          }
        </div>
      </div>
    `;
  }

  function renderRestPanel(step) {
    const next = step.nextExercise;
    const isSetRest = step.kind === 'set-rest';

    return `
      <div style="width: 100%; display: flex; flex-direction: column; align-items: center; gap: 0.9rem;">
        <p style="margin: 0; font-size: 0.95rem; color: var(--text-muted); font-weight: 600;">
          ${esc(step.subtitle || (isSetRest ? 'Catch your breath before the next set.' : 'Quick breather — get set for the next movement.'))}
        </p>
        ${
          next
            ? `
          <div class="up-next-card" style="max-width: 580px; padding: 1rem;">
            ${renderExerciseImage(next, repdbMap, { size: 'lg' })}
            <div style="min-width: 0; flex: 1;">
              <div class="badge badge-rest" style="margin-bottom: 0.4rem;">UP NEXT</div>
              <h3 style="margin: 0 0 0.4rem; font-size: 1.2rem; font-weight: 800; letter-spacing: -0.02em;">${esc(next.name)}</h3>
              <div style="display: flex; flex-wrap: wrap; gap: 0.4rem; margin-bottom: 0.45rem;">
                ${next.targetReps ? `<span class="badge badge-strength">${esc(next.targetReps)}</span>` : ''}
                ${next.tempo ? `<span class="badge badge-neutral">${esc(next.tempo)}</span>` : ''}
              </div>
              ${
                next.notes
                  ? `<p style="margin: 0; font-size: 0.85rem; color: var(--text-muted); line-height: 1.45;">${esc(next.notes)}</p>`
                  : ''
              }
            </div>
          </div>
        `
            : `<p style="margin: 0; color: var(--text-muted);">Almost done — catch your breath!</p>`
        }
      </div>
    `;
  }

  function renderActiveScreen() {
    const step = steps[stepIndex] || steps[0];
    const meta = PHASE_META[step?.kind] || PHASE_META.work;
    const timedStepsCount = Math.max(1, steps.filter((s) => s.kind !== 'complete').length);

    let progressText = `Step ${Math.min(stepIndex + 1, timedStepsCount)} of ${timedStepsCount}`;
    if ((step.kind === 'work' || step.kind === 'rest') && step.totalSets && step.totalExercises) {
      progressText = `Set ${step.setIndex} of ${step.totalSets} • Exercise ${step.exerciseIndex} of ${step.totalExercises}`;
    } else if (step.kind === 'set-rest' && step.totalSets) {
      progressText = `Set ${step.setIndex} of ${step.totalSets} Complete`;
    }

    const ratio = stepDurationSec > 0 ? clamp(remainingSec / stepDurationSec, 0, 1) : 0;
    const dashOffset = RING_CIRCUMFERENCE * (1 - ratio);
    const displaySec = Math.max(0, Math.ceil(remainingSec));
    const overallPct = computeOverallProgressPct();

    let detailPanel = '';
    if (step.kind === 'warmup' || step.kind === 'cooldown') {
      detailPanel = renderChecklistPanel(step);
    } else if (step.kind === 'rest' || step.kind === 'set-rest') {
      detailPanel = renderRestPanel(step);
    } else {
      detailPanel = renderWorkPanel(step);
    }

    return `
      <div
        class="player-overlay"
        data-phase="${esc(meta.tone)}"
        role="dialog"
        aria-modal="true"
        aria-label="${esc(meta.label)} — ${esc(step.title || dayPlan.title)}"
      >
        <header class="player-top">
          <div style="display: flex; align-items: center; gap: 0.65rem; flex-wrap: wrap; min-width: 0;">
            <span class="badge ${esc(meta.badgeClass)}">${esc(meta.label)}</span>
            <span style="font-size: 0.875rem; font-weight: 700; color: var(--text-muted);">${esc(progressText)}</span>
          </div>
          <div style="display: flex; align-items: center; gap: 0.35rem; flex-shrink: 0;">
            <button
              type="button"
              class="btn btn-icon btn-sm ${cues.soundEnabled ? 'btn-secondary' : 'btn-ghost'}"
              data-player-action="toggle-sound"
              aria-label="${cues.soundEnabled ? 'Mute sound cues' : 'Enable sound cues'}"
              aria-pressed="${cues.soundEnabled}"
              title="${cues.soundEnabled ? 'Sound On' : 'Sound Muted'}"
            >${icon(cues.soundEnabled ? 'volume' : 'volume-x')}</button>
            <button
              type="button"
              class="btn btn-icon btn-sm ${cues.voiceEnabled ? 'btn-secondary' : 'btn-ghost'}"
              data-player-action="toggle-voice"
              aria-label="${cues.voiceEnabled ? 'Disable voice callouts' : 'Enable voice callouts'}"
              aria-pressed="${cues.voiceEnabled}"
              title="${cues.voiceEnabled ? 'Voice On' : 'Voice Off'}"
            >${icon(cues.voiceEnabled ? 'mic' : 'mic-off')}</button>
            <button
              type="button"
              class="btn btn-icon btn-sm ${wakeLockActive && cues.wakeLockEnabled ? 'btn-success' : 'btn-ghost'}"
              data-player-action="toggle-wakelock"
              data-role="wakelock-btn"
              aria-label="Toggle keep screen awake"
              aria-pressed="${cues.wakeLockEnabled}"
              ${!isWakeLockSupported() ? 'disabled' : ''}
              title="${wakeLockActive ? 'Screen Wake Lock Active' : 'Keep Screen Awake'}"
            >${icon('lock')}</button>
            <button
              type="button"
              class="btn btn-ghost btn-icon btn-sm"
              data-player-action="close"
              aria-label="Exit workout"
              title="Exit workout (Esc)"
            >${icon('x')}</button>
          </div>
        </header>

        <div class="player-progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(overallPct)}">
          <div class="player-progress-fill" data-role="overall-progress" style="width: ${overallPct.toFixed(2)}%;"></div>
        </div>

        ${
          confirmingExit
            ? `
          <div role="alert" style="display: flex; align-items: center; justify-content: center; flex-wrap: wrap; gap: 0.75rem; padding: 0.75rem 1rem; background: var(--danger-soft); border-bottom: 1px solid var(--danger-border); font-size: 0.9rem; font-weight: 600;">
            <span>End this workout early?</span>
            <div style="display: flex; gap: 0.5rem;">
              <button type="button" class="btn btn-secondary btn-sm" data-player-action="cancel-exit">Keep Going</button>
              <button type="button" class="btn btn-danger btn-sm" data-player-action="confirm-exit">Exit Workout</button>
            </div>
          </div>
        `
            : ''
        }

        <main class="player-stage">
          <div class="timer-ring-wrap">
            <svg class="timer-ring" viewBox="0 0 220 220" aria-hidden="true">
              <circle class="timer-ring-bg" cx="110" cy="110" r="${RING_RADIUS}" />
              <circle
                class="timer-ring-fg"
                data-role="ring-progress"
                cx="110"
                cy="110"
                r="${RING_RADIUS}"
                stroke-dasharray="${RING_CIRCUMFERENCE.toFixed(2)}"
                stroke-dashoffset="${dashOffset.toFixed(2)}"
              />
            </svg>
            <div class="timer-ring-center">
              <div class="timer-digits" data-role="timer-digits">${formatTime(displaySec)}</div>
              <div class="timer-sublabel">${paused ? 'PAUSED' : esc(meta.label)}</div>
            </div>
          </div>

          ${detailPanel}
        </main>

        <footer class="player-controls">
          <button
            type="button"
            class="btn btn-secondary"
            data-player-action="prev"
            ${stepIndex === 0 ? 'disabled' : ''}
            aria-label="Previous step"
            title="Previous step (Left Arrow)"
          >
            ${icon('skip-back')}
            <span>Prev</span>
          </button>

          <button
            type="button"
            class="btn player-control-main"
            data-player-action="toggle-pause"
            aria-label="${paused ? 'Resume workout' : 'Pause workout'}"
            title="Pause / Resume (Space)"
          >
            ${icon(paused ? 'play' : 'pause')}
            <span>${paused ? 'Resume' : 'Pause'}</span>
          </button>

          <button
            type="button"
            class="btn btn-secondary"
            data-player-action="next"
            aria-label="Skip step"
            title="Next step (Right Arrow)"
          >
            <span>Skip</span>
            ${icon('skip-forward')}
          </button>

          <button
            type="button"
            class="btn btn-ghost"
            data-player-action="add-15"
            aria-label="Add 15 seconds"
            title="Add 15 seconds"
          >+15s</button>
        </footer>
      </div>
    `;
  }

  function renderCompleteScreen() {
    const workSteps = steps.filter((s) => s.kind === 'work' || s.kind === 'cardio');
    const setsCount = dayPlan.type === 'strength' ? overrides.sets : 1;
    const uniqueExercises = Array.isArray(dayPlan.exercises)
      ? dayPlan.exercises.length
      : workSteps.length;
    const elapsedLabel = formatDurationBadge(finalElapsedSec);

    return `
      <div class="player-overlay" data-phase="complete" role="dialog" aria-modal="true" aria-label="Workout Complete">
        <header class="player-top">
          <div style="display: flex; align-items: center; gap: 0.6rem;">
            <span class="badge badge-success">COMPLETE</span>
            <span style="font-size: 0.85rem; color: var(--text-muted); font-weight: 600;">${esc(dayPlan.label || 'Session Finished')}</span>
          </div>
          <button type="button" class="btn btn-ghost btn-icon btn-sm" data-player-action="finish-close" aria-label="Close">
            ${icon('x')}
          </button>
        </header>

        <main class="player-stage">
          <div class="player-complete">
            <div style="width: 68px; height: 68px; border-radius: 9999px; background: var(--success-soft); color: var(--success); border: 1px solid var(--success-border); display: inline-flex; align-items: center; justify-content: center; margin: 0 auto 1rem;">
              ${icon('check-circle', 'icon-lg')}
            </div>
            <h2 style="margin: 0 0 0.4rem; font-size: 1.7rem; font-weight: 800; letter-spacing: -0.025em;">
              Workout Complete!
            </h2>
            <p style="margin: 0 0 1.25rem; color: var(--text-muted); font-size: 0.95rem;">
              Great job finishing <strong>${esc(dayPlan.title)}</strong>. Today&rsquo;s progress is saved.
            </p>

            <div class="timer-config-grid" style="margin: 0 0 1.4rem;">
              <div class="stat-card" style="justify-content: center; flex-direction: column; gap: 0.2rem;">
                <span class="field-label">Elapsed Time</span>
                <strong class="stat-value" style="font-variant-numeric: tabular-nums;">${esc(elapsedLabel)}</strong>
              </div>
              ${
                dayPlan.type === 'strength'
                  ? `
                <div class="stat-card" style="justify-content: center; flex-direction: column; gap: 0.2rem;">
                  <span class="field-label">Sets Completed</span>
                  <strong class="stat-value" style="font-variant-numeric: tabular-nums;">${setsCount}</strong>
                </div>
              `
                  : ''
              }
              <div class="stat-card" style="justify-content: center; flex-direction: column; gap: 0.2rem;">
                <span class="field-label">Exercises</span>
                <strong class="stat-value" style="font-variant-numeric: tabular-nums;">${uniqueExercises}</strong>
              </div>
            </div>

            <button type="button" class="btn btn-primary btn-lg" data-player-action="finish-close" style="width: 100%;">
              ${icon('check')}
              <span>Done &mdash; Back to Schedule</span>
            </button>
          </div>
        </main>
      </div>
    `;
  }

  function render() {
    if (!container) return;
    if (!openState || !dayPlan) {
      container.innerHTML = '';
      return;
    }

    if (stage === 'ready') {
      container.innerHTML = renderReadyScreen();
    } else if (stage === 'complete') {
      container.innerHTML = renderCompleteScreen();
    } else {
      container.innerHTML = renderActiveScreen();
    }
  }

  function handleContainerClick(event) {
    if (!openState) return;
    const target = event.target.closest('[data-player-action]');
    if (!target || target.disabled) return;

    const action = target.dataset.playerAction;
    switch (action) {
      case 'close':
        requestClose();
        break;
      case 'cancel-exit':
        confirmingExit = false;
        togglePause();
        break;
      case 'confirm-exit':
      case 'finish-close':
        close();
        break;
      case 'start-now':
        startWorkout();
        break;
      case 'adjust': {
        const field = target.dataset.field;
        const delta = Number(target.dataset.delta);
        const min = Number(target.dataset.min);
        const max = Number(target.dataset.max);
        if (field && Number.isFinite(delta) && field in overrides) {
          overrides[field] = clamp(overrides[field] + delta, min, max);
          render();
        }
        break;
      }
      case 'set-cardio-min': {
        const mins = Number(target.dataset.minutes);
        if (Number.isFinite(mins) && mins >= 1) {
          overrides.cardioMinutes = clamp(Math.round(mins), 5, 90);
          render();
        }
        break;
      }
      case 'toggle-sound':
        unlockAudio();
        cues.soundEnabled = !cues.soundEnabled;
        syncSettingsOut();
        render();
        if (stage === 'active') updateLiveTimerDOM();
        break;
      case 'toggle-voice':
        cues.voiceEnabled = !cues.voiceEnabled;
        if (!cues.voiceEnabled) stopSpeech();
        syncSettingsOut();
        render();
        if (stage === 'active') updateLiveTimerDOM();
        break;
      case 'toggle-wakelock':
        if (!isWakeLockSupported()) break;
        cues.wakeLockEnabled = !cues.wakeLockEnabled;
        syncSettingsOut();
        syncWakeLock(stage === 'active' && cues.wakeLockEnabled);
        render();
        if (stage === 'active') updateLiveTimerDOM();
        break;
      case 'toggle-pause':
        togglePause();
        break;
      case 'prev':
        if (stepIndex > 0) enterStep(stepIndex - 1, { playCue: true });
        break;
      case 'next':
        enterStep(stepIndex + 1, { playCue: true });
        break;
      case 'add-15':
        addSeconds(15);
        break;
      case 'toggle-check': {
        const itemId = target.dataset.itemId;
        if (itemId) {
          if (checkedItems.has(itemId)) {
            checkedItems.delete(itemId);
          } else {
            checkedItems.add(itemId);
          }
          render();
          updateLiveTimerDOM();
        }
        break;
      }
      default:
        break;
    }
  }

  if (container) {
    container.addEventListener('click', handleContainerClick);
  }

  function open(nextDayPlan, nextRepdbMap, settings = {}, initialOverrides = {}) {
    if (!nextDayPlan) return;

    clearTickTimer();
    stopSpeech();

    dayPlan = nextDayPlan;
    repdbMap = nextRepdbMap || null;
    currentSettings = settings || null;
    cues = extractCues(settings);

    const defaultCardioSec =
      initialOverrides.cardioDurationSec ??
      (initialOverrides.minutes ? Number(initialOverrides.minutes) * 60 : null) ??
      (initialOverrides.cardioMinutes ? Number(initialOverrides.cardioMinutes) * 60 : null) ??
      nextDayPlan.exercises?.[0]?.durationSec ??
      nextDayPlan.workSec ??
      1500;

    overrides = {
      sets: clamp(Math.round(Number(initialOverrides.sets ?? nextDayPlan.sets ?? 3)), 2, 5),
      workSec: clamp(Math.round(Number(initialOverrides.workSec ?? nextDayPlan.workSec ?? 45)), 15, 90),
      restSec: clamp(Math.round(Number(initialOverrides.restSec ?? nextDayPlan.restSec ?? 15)), 10, 60),
      restBetweenSetsSec: Math.max(
        0,
        Math.round(Number(initialOverrides.restBetweenSetsSec ?? nextDayPlan.restBetweenSetsSec ?? 45)),
      ),
      warmupMinutes: clamp(
        Math.round(Number(initialOverrides.warmupMinutes ?? nextDayPlan.warmupMinutes ?? 0)),
        0,
        10,
      ),
      cooldownMinutes: clamp(
        Math.round(Number(initialOverrides.cooldownMinutes ?? nextDayPlan.cooldownMinutes ?? 0)),
        0,
        10,
      ),
      cardioMinutes: clamp(Math.round(Number(defaultCardioSec) / 60) || 25, 5, 90),
    };

    if (!openState && typeof document !== 'undefined') {
      prevBodyOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      if (typeof window !== 'undefined') {
        window.addEventListener('keydown', handleKeyDown);
      }
    }

    openState = true;
    confirmingExit = false;
    checkedItems = new Set();
    completedCallbackFired = false;

    if (initialOverrides.autoStart) {
      startWorkout();
    } else {
      stage = 'ready';
      render();
    }
  }

  function close() {
    clearTickTimer();
    stopSpeech();
    syncWakeLock(false);

    if (openState && typeof document !== 'undefined') {
      document.body.style.overflow = prevBodyOverflow;
      if (typeof window !== 'undefined') {
        window.removeEventListener('keydown', handleKeyDown);
      }
    }

    const wasOpen = openState;
    openState = false;
    stage = 'ready';
    paused = false;
    confirmingExit = false;
    dayPlan = null;
    steps = [];

    if (container) {
      container.innerHTML = '';
    }

    if (wasOpen) {
      onClose?.();
    }
  }

  function isOpen() {
    return openState;
  }

  return {
    open,
    close,
    isOpen,
  };
}
