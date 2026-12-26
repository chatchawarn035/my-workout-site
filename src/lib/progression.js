import { DAY_IDS } from '../data/defaultPlan.js';

const SECONDS_UNIT_RE = /\b(seconds?|secs?)\b|\d\s*s\b/i;
const RANGE_RE = /(\d+)\s*([–—-])\s*(\d+)/;
const SINGLE_NUM_RE = /(\d+)/;

/**
 * Increments numeric reps or duration ranges in strings like:
 * - '10–12 reps' (+2) -> '12–14 reps'
 * - '8–10 reps / leg' (+2) -> '10–12 reps / leg'
 * - '20–30 seconds' (+2 default -> +5s) -> '25–35 seconds'
 * - '10 reps' (+2) -> '12 reps'
 */
export function bumpRepsString(str, delta = 2) {
  if (typeof str !== 'string' || !str.trim()) {
    return typeof str === 'string' ? str : '';
  }

  const isSeconds = SECONDS_UNIT_RE.test(str);
  const step = isSeconds ? (delta === 2 ? 5 : delta) : delta;

  if (RANGE_RE.test(str)) {
    return str.replace(RANGE_RE, (_, low, dash, high) => {
      const nextLow = Math.max(1, Number(low) + step);
      const nextHigh = Math.max(nextLow, Number(high) + step);
      return `${nextLow}${dash}${nextHigh}`;
    });
  }

  if (SINGLE_NUM_RE.test(str)) {
    return str.replace(SINGLE_NUM_RE, (_, num) => String(Math.max(1, Number(num) + step)));
  }

  return str;
}

/**
 * Applies a one-click progressive overload upgrade across all strength days in `plan`.
 * Does not mutate the input `plan`.
 *
 * Supported `actionType`:
 * - 'add_reps': bumps targetReps (+2 reps / +5s holds) across strength days
 * - 'add_set': increments sets (+1, capped at 5) across strength days
 * - 'tighten_rest': reduces restSec (-5s, min 10s) & restBetweenSetsSec (-5s, min 15s)
 * - 'slow_tempo': upgrades tempo cue to include '3s slow lower'
 */
export function applyProgressionAction(plan, actionType) {
  const updatedPlan = structuredClone(plan);
  const strengthDays = DAY_IDS.map((id) => updatedPlan.days?.[id]).filter(
    (day) => day && day.type === 'strength',
  );

  if (strengthDays.length === 0) {
    return {
      plan: updatedPlan,
      summary: 'No strength days found to progress.',
    };
  }

  let changed = false;
  let summary = 'No progression changes applied.';

  if (actionType === 'add_reps') {
    for (const day of strengthDays) {
      for (const ex of day.exercises || []) {
        if (ex.targetReps) {
          const nextReps = bumpRepsString(ex.targetReps, 2);
          if (nextReps !== ex.targetReps) {
            ex.targetReps = nextReps;
            changed = true;
          }
        }
        if (typeof ex.durationSec === 'number' && ex.durationSec > 0) {
          const nextDur = Math.min(120, ex.durationSec + 5);
          if (nextDur !== ex.durationSec) {
            ex.durationSec = nextDur;
            changed = true;
          }
        }
      }
    }
    summary = changed
      ? 'Added +2 reps (and +5s on timed holds) across all strength days.'
      : 'No exercise rep targets were updated.';
  } else if (actionType === 'add_set') {
    let maxSetsAfter = 0;
    for (const day of strengthDays) {
      const currentSets = Number(day.sets) || 3;
      const nextSets = Math.min(5, currentSets + 1);
      if (nextSets > currentSets) {
        day.sets = nextSets;
        if (typeof day.estimatedMinutes === 'number') {
          day.estimatedMinutes += 5;
        }
        changed = true;
      }
      maxSetsAfter = Math.max(maxSetsAfter, day.sets);
    }
    summary = changed
      ? `Added +1 set across strength days (now ${maxSetsAfter} sets).`
      : 'Strength days are already at the maximum of 5 sets.';
  } else if (actionType === 'tighten_rest') {
    for (const day of strengthDays) {
      const currentRest = Number(day.restSec ?? 15);
      const nextRest = Math.max(10, currentRest - 5);
      if (nextRest < currentRest) {
        day.restSec = nextRest;
        changed = true;
      }

      const currentSetRest = Number(day.restBetweenSetsSec ?? 45);
      const nextSetRest = Math.max(15, currentSetRest - 5);
      if (nextSetRest < currentSetRest) {
        day.restBetweenSetsSec = nextSetRest;
        changed = true;
      }
    }
    summary = changed
      ? 'Shortened rest by 5s (min 10s between exercises, 15s between sets).'
      : 'Rest intervals are already at minimum (10s / 15s).';
  } else if (actionType === 'slow_tempo') {
    for (const day of strengthDays) {
      for (const ex of day.exercises || []) {
        const currentTempo = String(ex.tempo || '').trim();
        if (!/3s slow lower/i.test(currentTempo)) {
          if (!currentTempo) {
            ex.tempo = '3s slow lower';
          } else if (/controlled 3s lower/i.test(currentTempo)) {
            ex.tempo = '3s slow lower (controlled)';
          } else {
            ex.tempo = `${currentTempo} • 3s slow lower`;
          }
          changed = true;
        }
      }
    }
    summary = changed
      ? 'Upgraded strength exercises with 3s slow lower tempo cues.'
      : 'Strength exercises already include 3s slow lower tempo cues.';
  }

  if (changed) {
    updatedPlan.progressionLevel = (Number(updatedPlan.progressionLevel) || 1) + 1;
    updatedPlan.updatedAt = new Date().toISOString();
  }

  return {
    plan: updatedPlan,
    summary,
  };
}
