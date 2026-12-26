/**
 * Formats seconds into 'MM:SS' or 'H:MM:SS' (clamping negatives / non-finite to '00:00').
 */
export function formatTime(totalSeconds) {
  if (!Number.isFinite(totalSeconds) || totalSeconds <= 0) {
    return '00:00';
  }
  const sec = Math.floor(totalSeconds);
  const hours = Math.floor(sec / 3600);
  const minutes = Math.floor((sec % 3600) / 60);
  const seconds = sec % 60;
  const mm = String(minutes).padStart(2, '0');
  const ss = String(seconds).padStart(2, '0');
  return hours > 0 ? `${hours}:${mm}:${ss}` : `${mm}:${ss}`;
}

function toNonNegNumber(value, fallback) {
  if (value === undefined || value === null || value === '') return fallback;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

/**
 * Builds the flat ordered list of timed steps for the Guided Workout Player.
 */
export function buildGuidedSteps(dayPlan, overrides = {}) {
  if (!dayPlan || typeof dayPlan !== 'object') {
    return [
      {
        id: 'complete',
        kind: 'complete',
        durationSec: 0,
        title: 'Workout Complete!',
        subtitle: 'Great work showing up today.',
      },
    ];
  }

  const exercises = Array.isArray(dayPlan.exercises) ? dayPlan.exercises : [];
  const warmupItems = Array.isArray(dayPlan.warmupItems) ? dayPlan.warmupItems : [];
  const cooldownItems = Array.isArray(dayPlan.cooldownItems) ? dayPlan.cooldownItems : [];

  const sets = Math.round(toNonNegNumber(overrides.sets, toNonNegNumber(dayPlan.sets, 1)));
  const workSec = Math.max(
    1,
    Math.round(toNonNegNumber(overrides.workSec, toNonNegNumber(dayPlan.workSec, 45))),
  );
  const restSec = Math.round(toNonNegNumber(overrides.restSec, toNonNegNumber(dayPlan.restSec, 15)));
  const restBetweenSetsSec = Math.round(
    toNonNegNumber(
      overrides.restBetweenSetsSec,
      toNonNegNumber(dayPlan.restBetweenSetsSec, 45),
    ),
  );
  const warmupMinutes = toNonNegNumber(
    overrides.warmupMinutes,
    toNonNegNumber(dayPlan.warmupMinutes, 0),
  );
  const cooldownMinutes = toNonNegNumber(
    overrides.cooldownMinutes,
    toNonNegNumber(dayPlan.cooldownMinutes, 0),
  );
  const cardioDurationSec =
    overrides.cardioDurationSec !== undefined && overrides.cardioDurationSec !== null
      ? Math.max(1, Math.round(toNonNegNumber(overrides.cardioDurationSec, 1200)))
      : null;

  // Complete rest day with no custom exercises
  if (dayPlan.type === 'rest' && exercises.length === 0) {
    return [
      {
        id: 'rest-complete',
        kind: 'complete',
        durationSec: 0,
        title: dayPlan.title || 'Complete Rest',
        subtitle:
          dayPlan.subtitle || 'Full recovery day — hydrate, sleep well, and recharge.',
      },
    ];
  }

  const steps = [];

  // Strength circuit flow
  if (dayPlan.type === 'strength' && exercises.length > 0 && sets >= 1) {
    if (warmupMinutes > 0) {
      steps.push({
        id: 'warmup',
        kind: 'warmup',
        durationSec: Math.round(warmupMinutes * 60),
        title: 'Warm-Up',
        subtitle: 'Gentle mobility & circulation prep',
        checklist: warmupItems,
        nextExercise: exercises[0] || null,
      });
    }

    for (let setIndex = 1; setIndex <= sets; setIndex += 1) {
      for (let exIndex = 0; exIndex < exercises.length; exIndex += 1) {
        const ex = exercises[exIndex];
        const isLastInSet = exIndex === exercises.length - 1;
        const isLastSet = setIndex === sets;
        const nextExercise = !isLastInSet
          ? exercises[exIndex + 1]
          : !isLastSet
            ? exercises[0]
            : null;

        const durationSec =
          overrides.useExerciseDuration && Number(ex.durationSec) > 0
            ? Math.round(Number(ex.durationSec))
            : workSec;

        steps.push({
          id: `set-${setIndex}-ex-${exIndex + 1}`,
          kind: 'work',
          durationSec,
          title: ex.name,
          subtitle: ex.targetReps || '',
          setIndex,
          totalSets: sets,
          exerciseIndex: exIndex + 1,
          totalExercises: exercises.length,
          exercise: ex,
          nextExercise,
        });

        if (!isLastInSet && restSec > 0) {
          steps.push({
            id: `set-${setIndex}-rest-${exIndex + 1}`,
            kind: 'rest',
            durationSec: restSec,
            title: 'Rest',
            subtitle: `Next up: ${exercises[exIndex + 1].name}`,
            setIndex,
            totalSets: sets,
            exerciseIndex: exIndex + 1,
            totalExercises: exercises.length,
            nextExercise: exercises[exIndex + 1],
          });
        }
      }

      if (setIndex < sets && restBetweenSetsSec > 0) {
        steps.push({
          id: `set-rest-${setIndex}`,
          kind: 'set-rest',
          durationSec: restBetweenSetsSec,
          title: 'Set Recovery',
          subtitle: `Catch your breath before Set ${setIndex + 1}`,
          setIndex,
          totalSets: sets,
          nextExercise: exercises[0] || null,
        });
      }
    }

    if (cooldownMinutes > 0) {
      steps.push({
        id: 'cooldown',
        kind: 'cooldown',
        durationSec: Math.round(cooldownMinutes * 60),
        title: 'Cool-Down & Stretch',
        subtitle: 'Relax heart rate and stretch worked muscles',
        checklist: cooldownItems,
        nextExercise: null,
      });
    }

    steps.push({
      id: 'complete',
      kind: 'complete',
      durationSec: 0,
      title: 'Workout Complete!',
      subtitle: `Completed ${dayPlan.title || 'Full-Body Strength Circuit'}.`,
    });

    return steps;
  }

  // Cardio, recovery, or custom-exercise rest day flow
  if (warmupMinutes > 0) {
    steps.push({
      id: 'warmup',
      kind: 'warmup',
      durationSec: Math.round(warmupMinutes * 60),
      title: 'Warm-Up',
      subtitle: 'Gentle movement prep',
      checklist: warmupItems,
      nextExercise: exercises[0] || null,
    });
  }

  for (let exIndex = 0; exIndex < exercises.length; exIndex += 1) {
    const ex = exercises[exIndex];
    const isLast = exIndex === exercises.length - 1;
    const defaultDuration =
      Number(ex.durationSec) > 0
        ? Math.round(Number(ex.durationSec))
        : Number(dayPlan.workSec) > 0
          ? Math.round(Number(dayPlan.workSec))
          : 1200;
    const durationSec =
      exIndex === 0 && cardioDurationSec !== null ? cardioDurationSec : defaultDuration;

    steps.push({
      id: `cardio-${exIndex + 1}`,
      kind: 'cardio',
      durationSec,
      title: ex.name,
      subtitle: ex.targetReps || '',
      exerciseIndex: exIndex + 1,
      totalExercises: exercises.length,
      exercise: ex,
      nextExercise: isLast ? null : exercises[exIndex + 1],
    });

    if (!isLast && restSec > 0) {
      steps.push({
        id: `cardio-rest-${exIndex + 1}`,
        kind: 'rest',
        durationSec: restSec,
        title: 'Transition',
        subtitle: `Next up: ${exercises[exIndex + 1].name}`,
        exerciseIndex: exIndex + 1,
        totalExercises: exercises.length,
        nextExercise: exercises[exIndex + 1],
      });
    }
  }

  if (cooldownMinutes > 0) {
    steps.push({
      id: 'cooldown',
      kind: 'cooldown',
      durationSec: Math.round(cooldownMinutes * 60),
      title: 'Cool-Down & Stretch',
      subtitle: 'Slow your breathing and stretch tight muscles',
      checklist: cooldownItems,
      nextExercise: null,
    });
  }

  steps.push({
    id: 'complete',
    kind: 'complete',
    durationSec: 0,
    title: 'Workout Complete!',
    subtitle: `Completed ${dayPlan.title || 'your session'}.`,
  });

  return steps;
}

/**
 * Returns total duration in seconds across an array of guided steps.
 */
export function calculateTotalDuration(steps) {
  if (!Array.isArray(steps)) return 0;
  return steps.reduce((sum, step) => {
    const d = Number(step?.durationSec);
    return sum + (Number.isFinite(d) && d > 0 ? d : 0);
  }, 0);
}

/**
 * Creates initial state for standalone quick timers ('countdown' | 'interval' | 'stopwatch').
 */
export function createStandaloneTimerState(mode = 'countdown', config = {}) {
  if (mode === 'interval') {
    const workSec = Math.max(1, Math.round(toNonNegNumber(config.workSec, 45)));
    const restSec = Math.round(toNonNegNumber(config.restSec, 15));
    const totalRounds = Math.max(
      1,
      Math.round(toNonNegNumber(config.totalRounds ?? config.rounds, 6)),
    );
    return {
      mode: 'interval',
      workSec,
      restSec,
      totalRounds,
      currentRound: 1,
      phase: 'work',
      remainingSec: workSec,
      running: Boolean(config.running),
      finished: false,
    };
  }

  if (mode === 'stopwatch') {
    return {
      mode: 'stopwatch',
      elapsedSec: Math.round(toNonNegNumber(config.elapsedSec, 0)),
      running: Boolean(config.running),
      finished: false,
    };
  }

  const totalSec = Math.max(
    1,
    Math.round(toNonNegNumber(config.totalSec ?? config.durationSec, 1200)),
  );
  return {
    mode: 'countdown',
    totalSec,
    remainingSec: totalSec,
    running: Boolean(config.running),
    finished: false,
  };
}

/**
 * Advances a standalone timer state by 1 second, returning `{ state, event }`.
 * Events: 'tick' | 'countdown' | 'phase-work' | 'phase-rest' | 'complete' | null
 */
export function tickStandaloneTimer(state) {
  if (!state || !state.running || state.finished) {
    return { state, event: null };
  }

  if (state.mode === 'stopwatch') {
    return {
      state: {
        ...state,
        elapsedSec: state.elapsedSec + 1,
      },
      event: 'tick',
    };
  }

  if (state.mode === 'countdown') {
    const nextRemaining = Math.max(0, state.remainingSec - 1);
    if (nextRemaining === 0) {
      return {
        state: {
          ...state,
          remainingSec: 0,
          running: false,
          finished: true,
        },
        event: 'complete',
      };
    }
    return {
      state: {
        ...state,
        remainingSec: nextRemaining,
      },
      event: nextRemaining <= 3 ? 'countdown' : 'tick',
    };
  }

  if (state.mode === 'interval') {
    if (state.phase === 'done') {
      return {
        state: { ...state, remainingSec: 0, running: false, finished: true },
        event: null,
      };
    }

    const nextRemaining = state.remainingSec - 1;
    if (nextRemaining > 0) {
      return {
        state: {
          ...state,
          remainingSec: nextRemaining,
        },
        event: nextRemaining <= 3 ? 'countdown' : 'tick',
      };
    }

    // Current phase reached 0
    if (state.phase === 'work') {
      if (state.currentRound >= state.totalRounds) {
        return {
          state: {
            ...state,
            phase: 'done',
            remainingSec: 0,
            running: false,
            finished: true,
          },
          event: 'complete',
        };
      }

      if (state.restSec > 0) {
        return {
          state: {
            ...state,
            phase: 'rest',
            remainingSec: state.restSec,
          },
          event: 'phase-rest',
        };
      }

      return {
        state: {
          ...state,
          currentRound: state.currentRound + 1,
          phase: 'work',
          remainingSec: state.workSec,
        },
        event: 'phase-work',
      };
    }

    // Rest phase finished -> start next round work phase
    if (state.currentRound >= state.totalRounds) {
      return {
        state: {
          ...state,
          phase: 'done',
          remainingSec: 0,
          running: false,
          finished: true,
        },
        event: 'complete',
      };
    }

    return {
      state: {
        ...state,
        currentRound: state.currentRound + 1,
        phase: 'work',
        remainingSec: state.workSec,
      },
      event: 'phase-work',
    };
  }

  return { state, event: null };
}
