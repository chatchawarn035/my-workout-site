import { icon } from '../lib/icons.js';
import {
  createStandaloneTimerState,
  formatTime,
  tickStandaloneTimer,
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
import { esc } from './uiHelpers.js';

const RING_RADIUS = 96;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

export const QUICK_TIMER_PRESETS = Object.freeze([
  {
    id: 'stepper-20',
    label: '20m Mini Stepper',
    mode: 'countdown',
    totalSec: 1200,
    icon: 'footprints',
  },
  {
    id: 'stepper-25',
    label: '25m Mini Stepper',
    mode: 'countdown',
    totalSec: 1500,
    icon: 'footprints',
  },
  {
    id: 'stepper-30',
    label: '30m Mini Stepper',
    mode: 'countdown',
    totalSec: 1800,
    icon: 'footprints',
  },
  {
    id: 'circuit-45-15',
    label: '45s / 15s Circuit (6×3)',
    mode: 'interval',
    workSec: 45,
    restSec: 15,
    totalRounds: 18,
    icon: 'flame',
  },
  {
    id: 'plank-30',
    label: '30s Plank Hold',
    mode: 'countdown',
    totalSec: 30,
    icon: 'zap',
  },
  {
    id: 'cooldown-2m',
    label: '2m Cool-down',
    mode: 'countdown',
    totalSec: 120,
    icon: 'sparkles',
  },
]);

function clamp(val, min, max) {
  return Math.min(max, Math.max(min, val));
}

function readCues(getSettings) {
  const settings = typeof getSettings === 'function' ? getSettings() : null;
  const src = settings?.cues || settings || {};
  return {
    soundEnabled: src.soundEnabled !== false,
    voiceEnabled: src.voiceEnabled !== false,
    wakeLockEnabled: src.wakeLockEnabled !== false,
  };
}

/**
 * Creates the Quick Standalone Clock Timer controller (Countdown / Interval / Stopwatch).
 *
 * @param {{
 *   container?: HTMLElement | null,
 *   getSettings?: () => object,
 *   onSettingsChange?: (updatedSettings: object) => void,
 * }} options
 * @returns {{
 *   mount: (targetContainer?: HTMLElement | null) => void,
 *   startPreset: (preset: string | object) => void,
 *   unmount: () => void,
 * }}
 */
export function createQuickTimer({
  container: initialContainer = null,
  getSettings,
  onSettingsChange,
} = {}) {
  let root = initialContainer;
  let mounted = false;

  let mode = 'countdown'; // 'countdown' | 'interval' | 'stopwatch'
  let activePresetId = 'stepper-20';
  let activePresetLabel = '20m Mini Stepper';

  let countdownConfig = { minutes: 20, seconds: 0 };
  let intervalConfig = { workSec: 45, restSec: 15, totalRounds: 18 };
  let timerState = createStandaloneTimerState('countdown', { totalSec: 1200 });
  let phaseDurationSec = 1200;
  let laps = [];

  let tickTimerId = null;
  let lastTickAnchorMs = 0;
  let wakeLockActive = false;

  function clearTickTimer() {
    if (tickTimerId !== null) {
      clearInterval(tickTimerId);
      tickTimerId = null;
    }
  }

  function emitCueSettings(partialCues) {
    if (typeof onSettingsChange !== 'function') return;
    const prev = typeof getSettings === 'function' ? getSettings() : null;
    const mergedCues = { ...readCues(getSettings), ...partialCues };
    const next = prev ? { ...prev, cues: mergedCues } : { cues: mergedCues };
    onSettingsChange(next);
  }

  async function syncWakeLock(shouldHold) {
    const cues = readCues(getSettings);
    if (!shouldHold || !cues.wakeLockEnabled || !isWakeLockSupported()) {
      await releaseWakeLock();
      wakeLockActive = false;
      updateWakeLockBadge();
      return;
    }
    const acquired = await requestWakeLock();
    wakeLockActive = Boolean(acquired);
    updateWakeLockBadge();
  }

  function updateWakeLockBadge() {
    if (!root || !mounted) return;
    const btn = root.querySelector('[data-qt-role="wakelock-btn"]');
    if (!btn) return;
    const cues = readCues(getSettings);
    const active = cues.wakeLockEnabled && isWakeLockSupported();
    btn.classList.toggle('btn-success', active);
    btn.classList.toggle('btn-secondary', !active);
    btn.setAttribute('aria-pressed', String(cues.wakeLockEnabled));
  }

  function resetStateForCurrentMode() {
    clearTickTimer();
    syncWakeLock(false);
    laps = [];

    if (mode === 'countdown') {
      const totalSec = Math.max(
        5,
        countdownConfig.minutes * 60 + countdownConfig.seconds,
      );
      timerState = createStandaloneTimerState('countdown', { totalSec, running: false });
      phaseDurationSec = totalSec;
    } else if (mode === 'interval') {
      timerState = createStandaloneTimerState('interval', {
        workSec: intervalConfig.workSec,
        restSec: intervalConfig.restSec,
        totalRounds: intervalConfig.totalRounds,
        running: false,
      });
      phaseDurationSec = intervalConfig.workSec;
    } else {
      timerState = createStandaloneTimerState('stopwatch', { elapsedSec: 0, running: false });
      phaseDurationSec = 60;
    }
  }

  function getRingStyleMeta() {
    if (mode === 'interval') {
      if (timerState.phase === 'done' || timerState.finished) {
        return {
          tone: 'complete',
          phaseColor: 'var(--success)',
          badgeClass: 'badge-success',
          badge: `COMPLETE • ${timerState.totalRounds} / ${timerState.totalRounds} Rounds`,
          sublabel: 'DONE',
        };
      }
      if (timerState.phase === 'rest') {
        return {
          tone: 'rest',
          phaseColor: 'var(--phase-rest)',
          badgeClass: 'badge-rest',
          badge: `REST • Round ${timerState.currentRound} of ${timerState.totalRounds}`,
          sublabel: timerState.running ? 'REST' : 'PAUSED',
        };
      }
      return {
        tone: 'work',
        phaseColor: 'var(--phase-work)',
        badgeClass: 'badge-work',
        badge: `WORK • Round ${timerState.currentRound} of ${timerState.totalRounds}`,
        sublabel: timerState.running ? 'WORK' : 'READY',
      };
    }

    if (mode === 'stopwatch') {
      return {
        tone: 'stopwatch',
        phaseColor: 'var(--primary)',
        badgeClass: 'badge-primary',
        badge: 'STOPWATCH',
        sublabel: timerState.running ? 'RUNNING' : timerState.elapsedSec > 0 ? 'PAUSED' : 'READY',
      };
    }

    if (timerState.finished) {
      return {
        tone: 'complete',
        phaseColor: 'var(--success)',
        badgeClass: 'badge-success',
        badge: activePresetLabel || 'COUNTDOWN',
        sublabel: 'DONE',
      };
    }

    return {
      tone: 'countdown',
      phaseColor: 'var(--primary)',
      badgeClass: 'badge-primary',
      badge: activePresetLabel || 'COUNTDOWN',
      sublabel: timerState.running
        ? 'RUNNING'
        : timerState.remainingSec < phaseDurationSec
          ? 'PAUSED'
          : 'READY',
    };
  }

  function getDisplaySeconds() {
    if (mode === 'stopwatch') {
      return timerState.elapsedSec || 0;
    }
    return timerState.remainingSec || 0;
  }

  function getRingRatio() {
    if (mode === 'stopwatch') {
      if (!timerState.elapsedSec) return 0;
      const mod = timerState.elapsedSec % 60;
      return mod === 0 ? 1 : mod / 60;
    }
    if (timerState.finished) return 0;
    const denom = Math.max(1, phaseDurationSec);
    return clamp((timerState.remainingSec || 0) / denom, 0, 1);
  }

  function updateLiveRingDOM() {
    if (!root || !mounted) return;
    const digitsEl = root.querySelector('[data-qt-role="digits"]');
    if (digitsEl) {
      digitsEl.textContent = formatTime(getDisplaySeconds());
    }

    const ringEl = root.querySelector('[data-qt-role="ring-progress"]');
    if (ringEl) {
      const ratio = getRingRatio();
      const dashOffset = RING_CIRCUMFERENCE * (1 - ratio);
      ringEl.setAttribute('stroke-dashoffset', dashOffset.toFixed(2));
    }
  }

  function handleTimerEvent(event, prevPhase) {
    const cues = readCues(getSettings);
    if (!event) return;

    if (event === 'countdown') {
      if (cues.soundEnabled) playTick();
      return;
    }

    if (event === 'phase-work') {
      phaseDurationSec = timerState.workSec || intervalConfig.workSec;
      if (cues.soundEnabled) playGo();
      speakCue(`Work. Round ${timerState.currentRound}`, cues.voiceEnabled);
      render();
      return;
    }

    if (event === 'phase-rest') {
      phaseDurationSec = timerState.restSec || intervalConfig.restSec;
      if (cues.soundEnabled) playRest();
      speakCue('Rest', cues.voiceEnabled);
      render();
      return;
    }

    if (event === 'complete') {
      clearTickTimer();
      syncWakeLock(false);
      if (cues.soundEnabled) playComplete();
      speakCue('Timer complete! Great job!', cues.voiceEnabled);
      render();
      return;
    }

    if (prevPhase !== timerState.phase) {
      render();
    }
  }

  function onPollTick() {
    if (!timerState.running || timerState.finished) {
      clearTickTimer();
      return;
    }

    const now = Date.now();
    const elapsedWholeSec = Math.floor((now - lastTickAnchorMs) / 1000);
    if (elapsedWholeSec <= 0) return;

    lastTickAnchorMs += elapsedWholeSec * 1000;
    let lastEvent = null;
    const prevPhase = timerState.phase;

    const stepsToProcess = Math.min(elapsedWholeSec, 3600);
    for (let i = 0; i < stepsToProcess; i += 1) {
      const result = tickStandaloneTimer(timerState);
      timerState = result.state;
      if (result.event) {
        lastEvent = result.event;
      }
      if (result.event === 'phase-work' || result.event === 'phase-rest') {
        phaseDurationSec =
          result.event === 'phase-work'
            ? timerState.workSec || intervalConfig.workSec
            : timerState.restSec || intervalConfig.restSec;
      }
      if (timerState.finished || !timerState.running) {
        break;
      }
    }

    updateLiveRingDOM();
    if (lastEvent && lastEvent !== 'tick') {
      handleTimerEvent(lastEvent, prevPhase);
    }
  }

  function startRunning({ announce = true } = {}) {
    unlockAudio();
    if (timerState.finished) {
      resetStateForCurrentMode();
    }

    const cues = readCues(getSettings);
    const wasFreshInterval =
      mode === 'interval' &&
      !timerState.running &&
      timerState.currentRound === 1 &&
      timerState.phase === 'work' &&
      timerState.remainingSec === timerState.workSec;

    timerState = { ...timerState, running: true, finished: false };
    lastTickAnchorMs = Date.now();

    clearTickTimer();
    tickTimerId = setInterval(onPollTick, 200);
    syncWakeLock(true);

    if (announce && wasFreshInterval) {
      if (cues.soundEnabled) playGo();
      speakCue('Work. Round 1', cues.voiceEnabled);
    }

    render();
    updateLiveRingDOM();
  }

  function pauseRunning() {
    if (!timerState.running) return;
    clearTickTimer();
    timerState = { ...timerState, running: false };
    syncWakeLock(false);
    render();
    updateLiveRingDOM();
  }

  function bumpSeconds(deltaSec) {
    if (mode === 'stopwatch') return;

    if (timerState.finished) {
      if (mode === 'countdown') {
        timerState = {
          ...timerState,
          totalSec: deltaSec,
          remainingSec: deltaSec,
          finished: false,
          running: false,
        };
        phaseDurationSec = deltaSec;
      } else {
        return;
      }
    } else if (mode === 'countdown') {
      const nextRem = Math.max(1, timerState.remainingSec + deltaSec);
      const nextTotal = Math.max(timerState.totalSec + deltaSec, nextRem);
      timerState = {
        ...timerState,
        totalSec: nextTotal,
        remainingSec: nextRem,
      };
      phaseDurationSec = Math.max(phaseDurationSec + deltaSec, nextRem);
    } else if (mode === 'interval') {
      const nextRem = Math.max(1, timerState.remainingSec + deltaSec);
      timerState = {
        ...timerState,
        remainingSec: nextRem,
      };
      phaseDurationSec = Math.max(phaseDurationSec + deltaSec, nextRem);
    }

    updateLiveRingDOM();
  }

  function renderConfigStepper(field, label, value, unit, min, max, step = 1) {
    const disabledAll = timerState.running;
    return `
      <div class="field">
        <span class="field-label">${esc(label)}</span>
        <div class="stepper" style="justify-content: space-between;">
          <button
            type="button"
            class="btn btn-secondary btn-icon btn-sm"
            data-qt-action="adjust-config"
            data-field="${esc(field)}"
            data-delta="${-step}"
            data-min="${min}"
            data-max="${max}"
            ${disabledAll || value <= min ? 'disabled' : ''}
            aria-label="Decrease ${esc(label)}"
          >&minus;</button>
          <span class="stepper-val">${esc(value)}${esc(unit)}</span>
          <button
            type="button"
            class="btn btn-secondary btn-icon btn-sm"
            data-qt-action="adjust-config"
            data-field="${esc(field)}"
            data-delta="${step}"
            data-min="${min}"
            data-max="${max}"
            ${disabledAll || value >= max ? 'disabled' : ''}
            aria-label="Increase ${esc(label)}"
          >+</button>
        </div>
      </div>
    `;
  }

  function renderModeConfig() {
    if (mode === 'countdown') {
      return `
        <div class="timer-config-grid">
          ${renderConfigStepper('minutes', 'Minutes', countdownConfig.minutes, 'm', 0, 180, 1)}
          ${renderConfigStepper('seconds', 'Seconds', countdownConfig.seconds, 's', 0, 55, 5)}
        </div>
      `;
    }

    if (mode === 'interval') {
      const totalIntervalSec =
        intervalConfig.totalRounds * intervalConfig.workSec +
        Math.max(0, intervalConfig.totalRounds - 1) * intervalConfig.restSec;
      return `
        <div>
          <div class="timer-config-grid">
            ${renderConfigStepper('workSec', 'Work', intervalConfig.workSec, 's', 5, 300, 5)}
            ${renderConfigStepper('restSec', 'Rest', intervalConfig.restSec, 's', 0, 180, 5)}
            ${renderConfigStepper('totalRounds', 'Rounds', intervalConfig.totalRounds, '', 1, 50, 1)}
          </div>
          <div style="text-align: center; font-size: 0.85rem; color: var(--text-muted); margin-top: -0.4rem;">
            Total interval duration: <strong style="color: var(--text); font-variant-numeric: tabular-nums;">${formatTime(totalIntervalSec)}</strong>
          </div>
        </div>
      `;
    }

    return `
      <div style="margin-top: 1rem;">
        <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 0.65rem;">
          <span class="field-label">Recorded Laps</span>
          <button
            type="button"
            class="btn btn-secondary btn-sm"
            data-qt-action="lap"
            ${!timerState.running && timerState.elapsedSec === 0 ? 'disabled' : ''}
          >
            ${icon('plus')}
            <span>Record Lap</span>
          </button>
        </div>
        ${
          laps.length > 0
            ? `
          <ol style="list-style: none; margin: 0; padding: 0; display: grid; gap: 0.4rem;">
            ${laps
              .map(
                (lap, idx) => `
              <li style="display: flex; align-items: center; justify-content: space-between; padding: 0.5rem 0.75rem; background: var(--surface-muted); border: 1px solid var(--border); border-radius: var(--radius-xs); font-size: 0.875rem;">
                <span style="color: var(--text-muted); font-weight: 600;">Lap ${laps.length - idx}</span>
                <strong style="font-variant-numeric: tabular-nums;">+${formatTime(lap.splitSec)}</strong>
                <span style="color: var(--text-subtle); font-variant-numeric: tabular-nums;">${formatTime(lap.totalSec)}</span>
              </li>
            `,
              )
              .join('')}
          </ol>
        `
            : `<p style="margin: 0; font-size: 0.85rem; color: var(--text-muted); text-align: center;">Start the stopwatch and tap Record Lap to log splits.</p>`
        }
      </div>
    `;
  }

  function render() {
    if (!root || !mounted) return;
    const cues = readCues(getSettings);
    const wakeSupported = isWakeLockSupported();
    const ringMeta = getRingStyleMeta();
    const ratio = getRingRatio();
    const dashOffset = RING_CIRCUMFERENCE * (1 - ratio);

    root.innerHTML = `
      <section
        class="quick-timer-panel"
        data-mode="${esc(mode)}"
        data-phase="${esc(ringMeta.tone)}"
        style="--phase-color: ${ringMeta.phaseColor};"
        aria-label="Quick Standalone Timer"
      >
        <div style="margin-bottom: 1rem;">
          <h2 style="margin: 0 0 0.25rem; font-size: 1.35rem; font-weight: 800; display: flex; align-items: center; gap: 0.5rem; letter-spacing: -0.02em;">
            ${icon('timer')}
            <span>Quick Timer</span>
          </h2>
          <p style="margin: 0; font-size: 0.875rem; color: var(--text-muted);">
            One-tap Mini Stepper, Plank, Circuit, or freeform Countdown &amp; Stopwatch.
          </p>
        </div>

        <div class="preset-chips" role="group" aria-label="Quick timer presets">
          ${QUICK_TIMER_PRESETS.map((preset) => {
            const active = activePresetId === preset.id;
            return `
              <button
                type="button"
                class="preset-chip ${active ? 'is-active' : ''}"
                data-qt-action="select-preset"
                data-preset-id="${esc(preset.id)}"
                aria-pressed="${active}"
                style="${active ? 'border-color: var(--primary); background: var(--primary-soft); color: var(--primary);' : ''}"
              >
                ${icon(preset.icon)}
                <span>${esc(preset.label)}</span>
              </button>
            `;
          }).join('')}
        </div>

        <div class="mode-tabs" role="tablist" aria-label="Timer mode">
          ${[
            { id: 'countdown', label: 'Countdown' },
            { id: 'interval', label: 'Interval' },
            { id: 'stopwatch', label: 'Stopwatch' },
          ]
            .map(
              (tab) => `
            <button
              type="button"
              role="tab"
              class="mode-tab ${mode === tab.id ? 'is-active' : ''}"
              data-qt-action="set-mode"
              data-mode="${tab.id}"
              aria-selected="${mode === tab.id}"
            >${tab.label}</button>
          `,
            )
            .join('')}
        </div>

        <div style="display: flex; flex-direction: column; align-items: center; text-align: center; gap: 0.9rem; padding: 0.35rem 0;">
          <span class="badge ${esc(ringMeta.badgeClass)}">${esc(ringMeta.badge)}</span>

          <div class="timer-ring-wrap">
            <svg class="timer-ring" viewBox="0 0 220 220" aria-hidden="true">
              <circle class="timer-ring-bg" cx="110" cy="110" r="${RING_RADIUS}" />
              <circle
                class="timer-ring-fg"
                data-qt-role="ring-progress"
                cx="110"
                cy="110"
                r="${RING_RADIUS}"
                stroke-dasharray="${RING_CIRCUMFERENCE.toFixed(2)}"
                stroke-dashoffset="${dashOffset.toFixed(2)}"
              />
            </svg>
            <div class="timer-ring-center">
              <div class="timer-digits" data-qt-role="digits">${formatTime(getDisplaySeconds())}</div>
              <div class="timer-sublabel">${esc(ringMeta.sublabel)}</div>
            </div>
          </div>

          <div class="timer-controls">
            <button
              type="button"
              class="btn player-control-main"
              data-qt-action="toggle-run"
            >
              ${icon(timerState.running ? 'pause' : 'play')}
              <span>${timerState.running ? 'Pause' : timerState.finished ? 'Restart' : 'Start'}</span>
            </button>

            <button
              type="button"
              class="btn btn-secondary"
              data-qt-action="reset"
              aria-label="Reset timer"
            >
              ${icon('rotate-ccw')}
              <span>Reset</span>
            </button>

            ${
              mode !== 'stopwatch'
                ? `
              <button
                type="button"
                class="btn btn-ghost"
                data-qt-action="bump"
                data-delta="30"
              >+30s</button>
              <button
                type="button"
                class="btn btn-ghost"
                data-qt-action="bump"
                data-delta="60"
              >+1m</button>
            `
                : ''
            }
          </div>
        </div>

        ${renderModeConfig()}

        <div class="cue-toggles">
          <button
            type="button"
            class="btn btn-sm btn-pill ${cues.soundEnabled ? 'btn-success' : 'btn-secondary'}"
            data-qt-action="toggle-sound"
            aria-pressed="${cues.soundEnabled}"
            title="Toggle sound cues"
          >
            ${icon(cues.soundEnabled ? 'volume' : 'volume-x')}
            <span>Sound ${cues.soundEnabled ? 'On' : 'Off'}</span>
          </button>
          <button
            type="button"
            class="btn btn-sm btn-pill ${cues.voiceEnabled ? 'btn-success' : 'btn-secondary'}"
            data-qt-action="toggle-voice"
            aria-pressed="${cues.voiceEnabled}"
            title="Toggle voice callouts"
          >
            ${icon(cues.voiceEnabled ? 'mic' : 'mic-off')}
            <span>Voice ${cues.voiceEnabled ? 'On' : 'Off'}</span>
          </button>
          <button
            type="button"
            class="btn btn-sm btn-pill ${cues.wakeLockEnabled && wakeSupported ? 'btn-success' : 'btn-secondary'}"
            data-qt-action="toggle-wakelock"
            data-qt-role="wakelock-btn"
            aria-pressed="${cues.wakeLockEnabled}"
            ${!wakeSupported ? 'disabled title="Not supported in this browser"' : 'title="Keep screen awake while running"'}
          >
            ${icon('lock')}
            <span>${wakeSupported ? (cues.wakeLockEnabled ? 'Screen Awake' : 'Awake Off') : 'Awake N/A'}</span>
          </button>
        </div>
      </section>
    `;
  }

  function applyPreset(presetInput, { autoStart = false } = {}) {
    let preset = null;
    if (typeof presetInput === 'string') {
      preset = QUICK_TIMER_PRESETS.find((p) => p.id === presetInput) || null;
    } else if (presetInput && typeof presetInput === 'object') {
      preset = presetInput;
    }
    if (!preset) return;

    clearTickTimer();
    syncWakeLock(false);
    laps = [];

    const nextMode = preset.mode || 'countdown';
    mode = nextMode;
    activePresetId = preset.id || null;
    activePresetLabel = preset.label || '';

    if (nextMode === 'interval') {
      const workSec = clamp(Math.round(Number(preset.workSec ?? 45)), 5, 300);
      const restSec = clamp(Math.round(Number(preset.restSec ?? 15)), 0, 180);
      const totalRounds = clamp(
        Math.round(Number(preset.totalRounds ?? preset.rounds ?? 18)),
        1,
        50,
      );
      intervalConfig = { workSec, restSec, totalRounds };
      timerState = createStandaloneTimerState('interval', {
        workSec,
        restSec,
        totalRounds,
        running: false,
      });
      phaseDurationSec = workSec;
    } else if (nextMode === 'stopwatch') {
      timerState = createStandaloneTimerState('stopwatch', { elapsedSec: 0, running: false });
      phaseDurationSec = 60;
    } else {
      const sec =
        preset.totalSec ??
        preset.durationSec ??
        (preset.minutes ? Math.round(Number(preset.minutes) * 60) : 1200);
      const totalSec = clamp(Math.round(Number(sec) || 1200), 5, 10800);
      countdownConfig = {
        minutes: Math.floor(totalSec / 60),
        seconds: totalSec % 60,
      };
      timerState = createStandaloneTimerState('countdown', { totalSec, running: false });
      phaseDurationSec = totalSec;
    }

    if (autoStart) {
      startRunning({ announce: true });
    } else {
      render();
      updateLiveRingDOM();
    }
  }

  function handleClick(event) {
    if (!mounted) return;
    const btn = event.target.closest('[data-qt-action]');
    if (!btn || btn.disabled) return;

    const action = btn.dataset.qtAction;
    switch (action) {
      case 'select-preset': {
        const presetId = btn.dataset.presetId;
        if (presetId) {
          unlockAudio();
          applyPreset(presetId, { autoStart: false });
        }
        break;
      }
      case 'set-mode': {
        const nextMode = btn.dataset.mode;
        if (nextMode && nextMode !== mode) {
          mode = nextMode;
          activePresetId = null;
          activePresetLabel = '';
          resetStateForCurrentMode();
          render();
          updateLiveRingDOM();
        }
        break;
      }
      case 'toggle-run':
        if (timerState.running) {
          pauseRunning();
        } else {
          startRunning({ announce: true });
        }
        break;
      case 'reset':
        stopSpeech();
        resetStateForCurrentMode();
        render();
        updateLiveRingDOM();
        break;
      case 'bump': {
        const delta = Number(btn.dataset.delta);
        if (Number.isFinite(delta) && delta > 0) {
          bumpSeconds(delta);
        }
        break;
      }
      case 'adjust-config': {
        if (timerState.running) break;
        const field = btn.dataset.field;
        const delta = Number(btn.dataset.delta);
        const min = Number(btn.dataset.min);
        const max = Number(btn.dataset.max);
        if (!field || !Number.isFinite(delta)) break;

        activePresetId = null;
        activePresetLabel = '';

        if (mode === 'countdown' && field in countdownConfig) {
          countdownConfig[field] = clamp(countdownConfig[field] + delta, min, max);
          if (countdownConfig.minutes === 0 && countdownConfig.seconds < 5) {
            countdownConfig.seconds = 5;
          }
          resetStateForCurrentMode();
          render();
          updateLiveRingDOM();
        } else if (mode === 'interval' && field in intervalConfig) {
          intervalConfig[field] = clamp(intervalConfig[field] + delta, min, max);
          resetStateForCurrentMode();
          render();
          updateLiveRingDOM();
        }
        break;
      }
      case 'lap': {
        if (mode !== 'stopwatch') break;
        const totalSec = timerState.elapsedSec || 0;
        const prevTotal = laps.length > 0 ? laps[0].totalSec : 0;
        laps = [{ totalSec, splitSec: Math.max(0, totalSec - prevTotal) }, ...laps].slice(0, 12);
        render();
        updateLiveRingDOM();
        break;
      }
      case 'toggle-sound': {
        unlockAudio();
        const cues = readCues(getSettings);
        emitCueSettings({ soundEnabled: !cues.soundEnabled });
        render();
        updateLiveRingDOM();
        break;
      }
      case 'toggle-voice': {
        const cues = readCues(getSettings);
        const nextVoice = !cues.voiceEnabled;
        if (!nextVoice) stopSpeech();
        emitCueSettings({ voiceEnabled: nextVoice });
        render();
        updateLiveRingDOM();
        break;
      }
      case 'toggle-wakelock': {
        if (!isWakeLockSupported()) break;
        const cues = readCues(getSettings);
        const nextWake = !cues.wakeLockEnabled;
        emitCueSettings({ wakeLockEnabled: nextWake });
        syncWakeLock(timerState.running && nextWake);
        render();
        updateLiveRingDOM();
        break;
      }
      default:
        break;
    }
  }

  function bindContainer(target) {
    if (root && root !== target) {
      root.removeEventListener('click', handleClick);
    }
    if (target) {
      root = target;
      root.removeEventListener('click', handleClick);
      root.addEventListener('click', handleClick);
    }
  }

  function mount(targetContainer = root) {
    bindContainer(targetContainer);
    mounted = true;
    render();
    updateLiveRingDOM();
  }

  function startPreset(preset) {
    if (!mounted && root) {
      mount(root);
    }
    const autoStart =
      typeof preset === 'object' && preset !== null && preset.autoStart !== undefined
        ? Boolean(preset.autoStart)
        : true;
    applyPreset(preset, { autoStart });
  }

  function unmount() {
    clearTickTimer();
    stopSpeech();
    syncWakeLock(false);
    if (timerState.running) {
      timerState = { ...timerState, running: false };
    }
    if (root) {
      root.removeEventListener('click', handleClick);
      root.innerHTML = '';
    }
    mounted = false;
  }

  return {
    mount,
    startPreset,
    unmount,
  };
}
