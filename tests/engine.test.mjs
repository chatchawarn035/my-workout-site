import test from 'node:test';
import assert from 'node:assert/strict';

import {
  DAY_IDS,
  createDefaultWeeklyPlan,
  getLocalDateKey,
  getTodayDayId,
} from '../src/data/defaultPlan.js';
import {
  REPDB_ATTRIBUTION,
  REPDB_IMAGE_BASE_URL,
  REPDB_IMAGE_FALLBACK_BASE_URL,
  buildRepDBIndex,
  filterRepDBExercises,
  getRepDBFallbackImageUrl,
  getRepDBFilterOptions,
  getRepDBImageUrl,
  loadRepDBExercises,
} from '../src/data/repdbConfig.js';
import {
  buildGuidedSteps,
  calculateTotalDuration,
  createStandaloneTimerState,
  formatTime,
  tickStandaloneTimer,
} from '../src/lib/timerEngine.js';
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
} from '../src/lib/audioCues.js';
import {
  STORAGE_KEYS,
  computeStats,
  defaultSettings,
  exportBackupJson,
  loadAppState,
  markDayCompleted,
  parseBackupJson,
  resetPlanToDefault,
  saveCompletions,
  savePlan,
  saveSettings,
  toggleDayCompletion,
} from '../src/lib/storage.js';
import { applyProgressionAction, bumpRepsString } from '../src/lib/progression.js';

function createMemoryStorage(initial = {}) {
  const store = new Map(Object.entries(initial));
  return {
    getItem(key) {
      return store.has(key) ? store.get(key) : null;
    },
    setItem(key, value) {
      store.set(key, String(value));
    },
    removeItem(key) {
      store.delete(key);
    },
    clear() {
      store.clear();
    },
    _map: store,
  };
}

test('defaultPlan: DAY_IDS, getTodayDayId, and getLocalDateKey', () => {
  assert.deepEqual(DAY_IDS, ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']);

  // 2026-12-21 is Monday ... 2026-12-27 is Sunday
  assert.equal(getTodayDayId(new Date(2026, 11, 21)), 'mon');
  assert.equal(getTodayDayId(new Date(2026, 11, 22)), 'tue');
  assert.equal(getTodayDayId(new Date(2026, 11, 23)), 'wed');
  assert.equal(getTodayDayId(new Date(2026, 11, 24)), 'thu');
  assert.equal(getTodayDayId(new Date(2026, 11, 25)), 'fri');
  assert.equal(getTodayDayId(new Date(2026, 11, 26)), 'sat');
  assert.equal(getTodayDayId(new Date(2026, 11, 27)), 'sun');

  assert.equal(getLocalDateKey(new Date(2026, 0, 5)), '2026-01-05');
  assert.equal(getLocalDateKey(new Date(2026, 11, 26)), '2026-12-26');
});

test('defaultPlan: structure, exact circuit exercises, and all repdbIds verified in RepDB JSON', async () => {
  const plan = createDefaultWeeklyPlan();
  const plan2 = createDefaultWeeklyPlan();

  assert.equal(plan.version, 1);
  assert.equal(plan.name, 'Low-Impact Home Fat-Loss Plan');
  assert.equal(plan.progressionLevel, 1);
  assert.equal(plan.progressionTips.length, 2);
  assert.deepEqual(Object.keys(plan.days), DAY_IDS);

  // Fresh deep instances each call
  plan.days.mon.title = 'Mutated';
  assert.equal(plan2.days.mon.title, 'Full-Body Strength Circuit');

  for (const id of ['mon', 'wed', 'fri']) {
    const day = plan2.days[id];
    assert.equal(day.type, 'strength');
    assert.equal(day.sets, 3);
    assert.equal(day.workSec, 45);
    assert.equal(day.restSec, 15);
    assert.equal(day.restBetweenSetsSec, 45);
    assert.equal(day.warmupMinutes, 4);
    assert.equal(day.cooldownMinutes, 2);
    assert.equal(day.warmupItems.length, 4);
    assert.equal(day.exercises.length, 6);
    assert.equal(day.cooldownItems.length, 3);
    assert.deepEqual(
      day.exercises.map((e) => e.name),
      [
        'Pause Squats',
        'Push-ups (Incline or Knee)',
        'Reverse Lunges',
        'Glute Bridges',
        'Prone Cobra / Superman Hold',
        'Plank',
      ],
    );
  }

  for (const id of ['tue', 'thu']) {
    const day = plan2.days[id];
    assert.equal(day.type, 'cardio');
    assert.equal(day.exercises.length, 2);
    assert.equal(day.exercises[0].name, 'Mini Stepper');
    assert.equal(day.exercises[1].name, 'Evening Walk');
    assert.equal(day.cooldownItems.length, 2);
  }

  assert.equal(plan2.days.sat.type, 'recovery');
  assert.equal(plan2.days.sat.exercises.length, 4);
  assert.equal(plan2.days.sun.type, 'rest');
  assert.equal(plan2.days.sun.exercises.length, 0);

  // Verify every single repdbId referenced in defaultPlan exists in RepDB dataset
  const exercises = await loadRepDBExercises();
  const repdbMap = buildRepDBIndex(exercises);
  const referencedIds = new Set();

  for (const dayId of DAY_IDS) {
    const day = plan2.days[dayId];
    for (const item of [...day.warmupItems, ...day.exercises, ...day.cooldownItems]) {
      if (item.repdbId) {
        referencedIds.add(item.repdbId);
        assert.ok(
          repdbMap.has(item.repdbId),
          `repdbId "${item.repdbId}" on day "${dayId}" (${item.name}) must exist in repdbExercises.json`,
        );
      }
    }
  }
  assert.ok(referencedIds.size >= 14, 'Expected at least 14 unique verified RepDB IDs in plan');
});

test('timerEngine: formatTime handles edge cases cleanly', () => {
  assert.equal(formatTime(-10), '00:00');
  assert.equal(formatTime(NaN), '00:00');
  assert.equal(formatTime(0), '00:00');
  assert.equal(formatTime(5), '00:05');
  assert.equal(formatTime(45), '00:45');
  assert.equal(formatTime(65), '01:05');
  assert.equal(formatTime(1500), '25:00');
  assert.equal(formatTime(3600), '1:00:00');
  assert.equal(formatTime(3661), '1:01:01');
});

test('timerEngine: buildGuidedSteps for strength, overrides, cardio, recovery, and rest', () => {
  const plan = createDefaultWeeklyPlan();

  // Monday default strength circuit
  const monSteps = buildGuidedSteps(plan.days.mon);
  const workSteps = monSteps.filter((s) => s.kind === 'work');
  const restSteps = monSteps.filter((s) => s.kind === 'rest');
  const setRestSteps = monSteps.filter((s) => s.kind === 'set-rest');

  assert.equal(monSteps[0].kind, 'warmup');
  assert.equal(monSteps[0].durationSec, 240);
  assert.equal(monSteps[0].checklist.length, 4);
  assert.equal(workSteps.length, 18); // 3 sets * 6 exercises
  assert.equal(restSteps.length, 15); // 3 sets * 5 intra-set rests
  assert.equal(setRestSteps.length, 2); // between sets 1->2 and 2->3
  assert.equal(monSteps.at(-2).kind, 'cooldown');
  assert.equal(monSteps.at(-2).durationSec, 120);
  assert.equal(monSteps.at(-1).kind, 'complete');
  assert.equal(calculateTotalDuration(monSteps), 240 + 18 * 45 + 15 * 15 + 2 * 45 + 120);

  // Verify nextExercise chaining at set boundary
  const set1LastWork = workSteps[5];
  assert.equal(set1LastWork.setIndex, 1);
  assert.equal(set1LastWork.exerciseIndex, 6);
  assert.equal(set1LastWork.nextExercise.id, 'ex-pause-squat');
  assert.equal(workSteps[17].nextExercise, null);

  // Strength overrides (2 sets, 30s/10s, no warmup/cooldown)
  const customSteps = buildGuidedSteps(plan.days.mon, {
    sets: 2,
    workSec: 30,
    restSec: 10,
    restBetweenSetsSec: 20,
    warmupMinutes: 0,
    cooldownMinutes: 0,
  });
  assert.equal(customSteps.filter((s) => s.kind === 'warmup').length, 0);
  assert.equal(customSteps.filter((s) => s.kind === 'cooldown').length, 0);
  assert.equal(customSteps.filter((s) => s.kind === 'work').length, 12);
  assert.equal(customSteps.filter((s) => s.kind === 'rest').length, 10);
  assert.equal(customSteps.filter((s) => s.kind === 'set-rest').length, 1);
  assert.equal(calculateTotalDuration(customSteps), 12 * 30 + 10 * 10 + 20);

  // Tuesday cardio with cardioDurationSec override (30 min Mini Stepper)
  const tueSteps = buildGuidedSteps(plan.days.tue, { cardioDurationSec: 1800 });
  assert.equal(tueSteps[0].kind, 'cardio');
  assert.equal(tueSteps[0].exercise.id, 'ex-stepper');
  assert.equal(tueSteps[0].durationSec, 1800);
  assert.equal(tueSteps[1].kind, 'cardio');
  assert.equal(tueSteps[1].exercise.id, 'ex-walk');
  assert.equal(tueSteps[1].durationSec, 1200);
  assert.equal(tueSteps[2].kind, 'cooldown');
  assert.equal(tueSteps[3].kind, 'complete');

  // Saturday recovery
  const satSteps = buildGuidedSteps(plan.days.sat);
  assert.equal(satSteps.filter((s) => s.kind === 'cardio').length, 4);
  assert.equal(satSteps.filter((s) => s.kind === 'rest').length, 3);
  assert.equal(satSteps.at(-1).kind, 'complete');

  // Sunday rest
  const sunSteps = buildGuidedSteps(plan.days.sun);
  assert.equal(sunSteps.length, 1);
  assert.equal(sunSteps[0].kind, 'complete');

  // Sunday with user-added custom exercise runs as recovery/cardio
  const customSun = structuredClone(plan.days.sun);
  customSun.exercises.push({ id: 'custom-stretch', name: 'Light Stretch', durationSec: 300 });
  const customSunSteps = buildGuidedSteps(customSun);
  assert.equal(customSunSteps.length, 2);
  assert.equal(customSunSteps[0].kind, 'cardio');
  assert.equal(customSunSteps[0].durationSec, 300);
});

test('timerEngine: standalone countdown, interval, and stopwatch state transitions', () => {
  // Countdown
  let cd = createStandaloneTimerState('countdown', { totalSec: 5, running: true });
  let res = tickStandaloneTimer(cd);
  assert.equal(res.state.remainingSec, 4);
  assert.equal(res.event, 'tick');

  res = tickStandaloneTimer(res.state);
  assert.equal(res.state.remainingSec, 3);
  assert.equal(res.event, 'countdown');

  res = tickStandaloneTimer(res.state);
  assert.equal(res.state.remainingSec, 2);
  assert.equal(res.event, 'countdown');

  res = tickStandaloneTimer(res.state);
  assert.equal(res.state.remainingSec, 1);
  assert.equal(res.event, 'countdown');

  res = tickStandaloneTimer(res.state);
  assert.equal(res.state.remainingSec, 0);
  assert.equal(res.state.finished, true);
  assert.equal(res.state.running, false);
  assert.equal(res.event, 'complete');

  // Subsequent tick is a no-op
  const afterDone = tickStandaloneTimer(res.state);
  assert.equal(afterDone.event, null);

  // Interval: 2 rounds, 2s work, 2s rest
  let iv = createStandaloneTimerState('interval', {
    workSec: 2,
    restSec: 2,
    totalRounds: 2,
    running: true,
  });
  // Work R1: 2 -> 1 (countdown)
  res = tickStandaloneTimer(iv);
  assert.equal(res.state.phase, 'work');
  assert.equal(res.state.currentRound, 1);
  assert.equal(res.state.remainingSec, 1);
  assert.equal(res.event, 'countdown');

  // Work R1 -> Rest R1
  res = tickStandaloneTimer(res.state);
  assert.equal(res.state.phase, 'rest');
  assert.equal(res.state.currentRound, 1);
  assert.equal(res.state.remainingSec, 2);
  assert.equal(res.event, 'phase-rest');

  // Rest R1: 2 -> 1 (countdown)
  res = tickStandaloneTimer(res.state);
  assert.equal(res.state.remainingSec, 1);
  assert.equal(res.event, 'countdown');

  // Rest R1 -> Work R2
  res = tickStandaloneTimer(res.state);
  assert.equal(res.state.phase, 'work');
  assert.equal(res.state.currentRound, 2);
  assert.equal(res.state.remainingSec, 2);
  assert.equal(res.event, 'phase-work');

  // Work R2: 2 -> 1 -> complete
  res = tickStandaloneTimer(res.state);
  assert.equal(res.state.remainingSec, 1);
  res = tickStandaloneTimer(res.state);
  assert.equal(res.state.phase, 'done');
  assert.equal(res.state.finished, true);
  assert.equal(res.state.running, false);
  assert.equal(res.event, 'complete');

  // Stopwatch
  let sw = createStandaloneTimerState('stopwatch', { running: false });
  assert.equal(tickStandaloneTimer(sw).event, null);
  sw = { ...sw, running: true };
  res = tickStandaloneTimer(sw);
  assert.equal(res.state.elapsedSec, 1);
  assert.equal(res.event, 'tick');
  res = tickStandaloneTimer(res.state);
  assert.equal(res.state.elapsedSec, 2);
});

test('progression: bumpRepsString and all 4 applyProgressionAction modes + caps', () => {
  assert.equal(bumpRepsString('10–12 reps', 2), '12–14 reps');
  assert.equal(bumpRepsString('8–10 reps / leg', 2), '10–12 reps / leg');
  assert.equal(bumpRepsString('20–30 seconds'), '25–35 seconds');
  assert.equal(bumpRepsString('10 reps', 2), '12 reps');
  assert.equal(bumpRepsString('60s hold'), '65s hold');
  assert.equal(bumpRepsString('8-10 reps', 2), '10-12 reps');

  const base = createDefaultWeeklyPlan();

  // add_reps
  const r1 = applyProgressionAction(base, 'add_reps');
  assert.equal(base.days.mon.exercises[0].targetReps, '10–12 reps'); // original unmutated
  assert.equal(r1.plan.days.mon.exercises[0].targetReps, '12–14 reps');
  assert.equal(r1.plan.days.wed.exercises[2].targetReps, '10–12 reps / leg');
  assert.equal(r1.plan.days.fri.exercises[5].targetReps, '25–35 seconds');
  assert.equal(r1.plan.days.fri.exercises[5].durationSec, 35);
  assert.equal(r1.plan.days.tue.exercises[0].targetReps, '20–30 minutes'); // cardio untouched
  assert.equal(r1.plan.progressionLevel, 2);
  assert.ok(r1.summary.length > 0);

  // add_set + cap at 5
  const s1 = applyProgressionAction(base, 'add_set');
  assert.equal(s1.plan.days.mon.sets, 4);
  const s2 = applyProgressionAction(s1.plan, 'add_set');
  assert.equal(s2.plan.days.mon.sets, 5);
  const s3 = applyProgressionAction(s2.plan, 'add_set');
  assert.equal(s3.plan.days.mon.sets, 5);
  assert.equal(s3.plan.progressionLevel, s2.plan.progressionLevel);

  // tighten_rest + min caps (10s / 15s)
  let tPlan = base;
  for (let i = 0; i < 10; i += 1) {
    tPlan = applyProgressionAction(tPlan, 'tighten_rest').plan;
  }
  assert.equal(tPlan.days.mon.restSec, 10);
  assert.equal(tPlan.days.mon.restBetweenSetsSec, 15);
  assert.equal(tPlan.days.fri.restSec, 10);

  // slow_tempo
  const tempoRes = applyProgressionAction(base, 'slow_tempo');
  for (const ex of tempoRes.plan.days.mon.exercises) {
    assert.match(ex.tempo, /3s slow lower/i);
  }
  const tempoRepeat = applyProgressionAction(tempoRes.plan, 'slow_tempo');
  assert.equal(tempoRepeat.plan.progressionLevel, tempoRes.plan.progressionLevel);
});

test('storage: loadAppState, persistence, completion toggling, stats, backup roundtrip & validation', () => {
  const mem = createMemoryStorage();

  // Default state on empty storage
  const initial = loadAppState(mem);
  assert.equal(initial.plan.version, 1);
  assert.deepEqual(initial.completions, []);
  assert.deepEqual(initial.settings, defaultSettings());

  // Save settings mirrors theme
  saveSettings(
    { theme: 'dark', cues: { soundEnabled: false, voiceEnabled: true, wakeLockEnabled: false } },
    mem,
  );
  assert.equal(mem.getItem(STORAGE_KEYS.theme), 'dark');
  const loadedSettings = loadAppState(mem).settings;
  assert.equal(loadedSettings.theme, 'dark');
  assert.equal(loadedSettings.cues.soundEnabled, false);
  assert.equal(loadedSettings.cues.wakeLockEnabled, false);

  // Setting theme to 'system' clears mirror key so prefers-color-scheme takes over
  saveSettings({ ...loadedSettings, theme: 'system' }, mem);
  assert.equal(mem.getItem(STORAGE_KEYS.theme), null);

  // Toggle & mark completion
  let comps = toggleDayCompletion([], '2026-12-21', 'mon', 25);
  assert.equal(comps.length, 1);
  assert.equal(comps[0].dateKey, '2026-12-21');
  comps = markDayCompleted(comps, '2026-12-21', 'mon', 30);
  assert.equal(comps.length, 1);
  assert.equal(comps[0].durationMinutes, 30);
  comps = toggleDayCompletion(comps, '2026-12-21', 'mon');
  assert.equal(comps.length, 0);

  // computeStats: week window Mon 2026-12-21 .. Sun 2026-12-27, checking on Sat 2026-12-26
  const sampleComps = [
    { dateKey: '2026-12-20', dayId: 'sun', durationMinutes: 20 }, // previous week
    { dateKey: '2026-12-21', dayId: 'mon', durationMinutes: 25 },
    { dateKey: '2026-12-24', dayId: 'thu', durationMinutes: 30 },
    { dateKey: '2026-12-25', dayId: 'fri', durationMinutes: 25 },
    { dateKey: '2026-12-26', dayId: 'sat', durationMinutes: 20 },
  ];
  const statsSat = computeStats(sampleComps, new Date(2026, 11, 26));
  assert.equal(statsSat.completedThisWeek, 4);
  assert.deepEqual(statsSat.weekCompletedDayIds, ['mon', 'thu', 'fri', 'sat']);
  assert.equal(statsSat.currentStreak, 3); // Dec 24, 25, 26
  assert.equal(statsSat.totalSessions, 5);
  assert.equal(statsSat.isCompletedToday, true);

  // Sunday edge case (Dec 27, not completed yet, streak carries from Dec 26)
  const statsSun = computeStats(sampleComps, new Date(2026, 11, 27));
  assert.equal(statsSun.completedThisWeek, 4);
  assert.equal(statsSun.currentStreak, 3);
  assert.equal(statsSun.isCompletedToday, false);

  // Backup export & import roundtrip
  const customPlan = applyProgressionAction(initial.plan, 'add_reps').plan;
  savePlan(customPlan, mem);
  saveCompletions(sampleComps, mem);

  const json = exportBackupJson({
    plan: customPlan,
    completions: sampleComps,
    settings: { theme: 'light', cues: { soundEnabled: true, voiceEnabled: false, wakeLockEnabled: true } },
  });
  const parsed = parseBackupJson(json);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.data.plan.progressionLevel, 2);
  assert.equal(parsed.data.completions.length, 5);
  assert.equal(parsed.data.settings.theme, 'light');
  assert.equal(parsed.data.settings.cues.voiceEnabled, false);

  // Invalid backup rejection
  assert.equal(parseBackupJson('not json').ok, false);
  assert.equal(parseBackupJson(JSON.stringify({ schema: 'wrong/v0' })).ok, false);
  assert.equal(
    parseBackupJson(
      JSON.stringify({
        schema: 'my-workout-studio/v1',
        plan: { days: { mon: { title: 'Only Mon', type: 'strength', exercises: [] } } },
        completions: [],
      }),
    ).ok,
    false,
  );
  assert.equal(
    parseBackupJson(
      JSON.stringify({
        schema: 'my-workout-studio/v1',
        plan: customPlan,
        completions: [{ dateKey: 'bad-date', dayId: 'mon' }],
      }),
    ).ok,
    false,
  );

  // resetPlanToDefault
  const reset = resetPlanToDefault(mem);
  assert.equal(reset.progressionLevel, 1);
  assert.equal(loadAppState(mem).plan.progressionLevel, 1);
});

test('audioCues: graceful no-op in Node environment without browser APIs', async () => {
  assert.equal(unlockAudio(), false);
  assert.doesNotThrow(() => {
    playTick();
    playGo();
    playRest();
    playComplete();
    stopSpeech();
  });
  assert.equal(speakCue('Start squats', true), false);
  assert.equal(isWakeLockSupported(), false);
  assert.equal(await requestWakeLock(), false);
  await releaseWakeLock();
});

test('repdbConfig: dataset loading, indexing, filtering, and image URL helpers', async () => {
  const list = await loadRepDBExercises();
  assert.equal(list.length, 708);
  assert.equal(await loadRepDBExercises(), list); // cached promise

  const index = buildRepDBIndex(list);
  assert.equal(index.size, 708);
  const squat = index.get('bodyweight-squat');
  assert.ok(squat);
  assert.equal(squat.name, 'Bodyweight Squat');

  assert.equal(
    getRepDBImageUrl(squat.image),
    `${REPDB_IMAGE_BASE_URL}${squat.image}`,
  );
  assert.equal(
    getRepDBFallbackImageUrl(squat.image),
    `${REPDB_IMAGE_FALLBACK_BASE_URL}${squat.image}`,
  );
  assert.equal(getRepDBImageUrl(''), null);
  assert.equal(REPDB_ATTRIBUTION.url, 'https://repdb.co');

  const opts = getRepDBFilterOptions(list);
  assert.ok(opts.bodyParts.length >= 5);
  assert.ok(opts.difficulties.length >= 3);

  const filtered = filterRepDBExercises(list, {
    query: 'plank',
    bodyweightOnly: true,
  });
  assert.ok(filtered.length > 0);
  assert.ok(filtered.every((ex) => ex.isBodyweight));
  assert.ok(filtered.some((ex) => ex.id === 'plank'));
});
