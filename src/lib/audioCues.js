let audioCtx = null;
let wakeLockSentinel = null;
let wakeLockDesired = false;
let visibilityBound = false;

function getAudioContextCtor() {
  if (typeof globalThis === 'undefined') return null;
  return globalThis.AudioContext || globalThis.webkitAudioContext || null;
}

function getAudioContext() {
  if (audioCtx) return audioCtx;
  const Ctor = getAudioContextCtor();
  if (!Ctor) return null;
  try {
    audioCtx = new Ctor();
    return audioCtx;
  } catch {
    return null;
  }
}

/**
 * Unlocks / resumes Web Audio API inside a user gesture. Safe no-op if unavailable.
 */
export function unlockAudio() {
  const ctx = getAudioContext();
  if (!ctx) return false;
  try {
    if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
      ctx.resume().catch(() => {});
    }
    return true;
  } catch {
    return false;
  }
}

function playTone(frequency, durationSec, { type = 'sine', volume = 0.14, delaySec = 0 } = {}) {
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
      ctx.resume().catch(() => {});
    }
    const start = ctx.currentTime + delaySec;
    const end = start + durationSec;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(frequency, start);

    const attack = Math.min(0.015, durationSec * 0.25);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(volume, start + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, end);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(start);
    osc.stop(end + 0.02);
  } catch {
    // Silent no-op when audio playback is blocked or unavailable
  }
}

/**
 * Short countdown tick cue (3-2-1).
 */
export function playTick() {
  playTone(880, 0.085, { type: 'sine', volume: 0.12 });
}

/**
 * Energetic ascending two-tone chime for starting a work/cardio interval.
 */
export function playGo() {
  playTone(587.33, 0.12, { type: 'triangle', volume: 0.15, delaySec: 0 });
  playTone(880, 0.22, { type: 'triangle', volume: 0.16, delaySec: 0.11 });
}

/**
 * Calm descending two-tone chime for entering rest or cool-down.
 */
export function playRest() {
  playTone(659.25, 0.13, { type: 'sine', volume: 0.13, delaySec: 0 });
  playTone(493.88, 0.22, { type: 'sine', volume: 0.13, delaySec: 0.12 });
}

/**
 * Celebratory arpeggio chime for completing a workout or timer.
 */
export function playComplete() {
  const notes = [523.25, 659.25, 783.99, 1046.5];
  notes.forEach((freq, idx) => {
    playTone(freq, idx === notes.length - 1 ? 0.36 : 0.14, {
      type: 'triangle',
      volume: 0.15,
      delaySec: idx * 0.11,
    });
  });
}

/**
 * Speaks a short voice callout via Web Speech API. No-ops gracefully when unavailable.
 */
export function speakCue(text, enabled = true) {
  if (!enabled || !text) return false;
  if (
    typeof globalThis === 'undefined' ||
    !globalThis.speechSynthesis ||
    typeof globalThis.SpeechSynthesisUtterance !== 'function'
  ) {
    return false;
  }

  try {
    globalThis.speechSynthesis.cancel();
    const utterance = new globalThis.SpeechSynthesisUtterance(String(text));
    utterance.rate = 1.02;
    utterance.pitch = 1.0;
    utterance.lang = 'en-US';
    globalThis.speechSynthesis.speak(utterance);
    return true;
  } catch {
    return false;
  }
}

/**
 * Cancels any active speech synthesis output.
 */
export function stopSpeech() {
  if (typeof globalThis === 'undefined' || !globalThis.speechSynthesis) return;
  try {
    globalThis.speechSynthesis.cancel();
  } catch {
    // Ignore speech synthesis errors
  }
}

/**
 * Returns true if the Screen Wake Lock API is available in this browser.
 */
export function isWakeLockSupported() {
  return Boolean(
    typeof navigator !== 'undefined' &&
      navigator.wakeLock &&
      typeof navigator.wakeLock.request === 'function',
  );
}

async function acquireWakeLockSentinel() {
  if (!isWakeLockSupported() || !wakeLockDesired) return false;
  try {
    if (wakeLockSentinel && !wakeLockSentinel.released) {
      return true;
    }
    const sentinel = await navigator.wakeLock.request('screen');
    wakeLockSentinel = sentinel;
    if (typeof sentinel.addEventListener === 'function') {
      sentinel.addEventListener('release', () => {
        if (wakeLockSentinel === sentinel) {
          wakeLockSentinel = null;
        }
      });
    }
    return true;
  } catch {
    return false;
  }
}

function handleVisibilityChange() {
  if (
    wakeLockDesired &&
    typeof document !== 'undefined' &&
    document.visibilityState === 'visible'
  ) {
    acquireWakeLockSentinel().catch(() => {});
  }
}

/**
 * Requests a screen wake lock and automatically re-acquires on tab visibility return.
 */
export async function requestWakeLock() {
  wakeLockDesired = true;
  if (!isWakeLockSupported()) return false;

  if (
    !visibilityBound &&
    typeof document !== 'undefined' &&
    typeof document.addEventListener === 'function'
  ) {
    document.addEventListener('visibilitychange', handleVisibilityChange);
    visibilityBound = true;
  }

  return acquireWakeLockSentinel();
}

/**
 * Releases any active screen wake lock and stops automatic re-acquisition.
 */
export async function releaseWakeLock() {
  wakeLockDesired = false;
  if (!wakeLockSentinel) return;
  const sentinel = wakeLockSentinel;
  wakeLockSentinel = null;
  try {
    if (typeof sentinel.release === 'function') {
      await sentinel.release();
    }
  } catch {
    // Ignore release errors
  }
}
