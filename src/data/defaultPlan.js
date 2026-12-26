export const DAY_IDS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

export const DAY_META = {
  mon: { shortLabel: 'Mon', label: 'Monday' },
  tue: { shortLabel: 'Tue', label: 'Tuesday' },
  wed: { shortLabel: 'Wed', label: 'Wednesday' },
  thu: { shortLabel: 'Thu', label: 'Thursday' },
  fri: { shortLabel: 'Fri', label: 'Friday' },
  sat: { shortLabel: 'Sat', label: 'Saturday' },
  sun: { shortLabel: 'Sun', label: 'Sunday' },
};

const JS_DAY_TO_ID = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

/**
 * Returns the day ID ('mon'..'sun') corresponding to the local weekday of `date`.
 */
export function getTodayDayId(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  return JS_DAY_TO_ID[d.getDay()];
}

/**
 * Returns local calendar date formatted as 'YYYY-MM-DD'.
 */
export function getLocalDateKey(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  const year = String(d.getFullYear()).padStart(4, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function createStrengthDay(dayId) {
  return {
    id: dayId,
    shortLabel: DAY_META[dayId].shortLabel,
    label: DAY_META[dayId].label,
    type: 'strength',
    title: 'Full-Body Strength Circuit',
    subtitle: 'Low-impact fat-loss strength circuit (20–30 min)',
    estimatedMinutes: 25,
    sets: 3,
    workSec: 45,
    restSec: 15,
    restBetweenSetsSec: 45,
    warmupMinutes: 4,
    cooldownMinutes: 2,
    warmupItems: [
      {
        id: 'wu-arm',
        name: 'Arm Circles',
        notes: '30s forward & backward',
        repdbId: 'bodyweight-lateral-raise',
      },
      {
        id: 'wu-hip',
        name: 'Hip Circles',
        notes: '30s each direction',
        repdbId: 'torso-twists',
      },
      {
        id: 'wu-squat',
        name: 'Slow Bodyweight Squats',
        notes: '8–10 controlled reps',
        repdbId: 'bodyweight-squat',
      },
      {
        id: 'wu-march',
        name: 'Gentle Marching in Place',
        notes: '60s light knees & arm swing',
        repdbId: 'high-knees',
      },
    ],
    exercises: [
      {
        id: 'ex-pause-squat',
        name: 'Pause Squats',
        repdbId: 'bodyweight-squat',
        targetReps: '10–12 reps',
        tempo: 'Pause 2s at bottom',
        notes: 'Keep chest tall, knees tracking over toes; pause 2 seconds at the bottom.',
      },
      {
        id: 'ex-pushup',
        name: 'Push-ups (Incline or Knee)',
        repdbId: 'incline-push-ups',
        targetReps: '8–12 reps',
        tempo: 'Controlled 3s lower',
        notes: 'Use a sturdy counter/bench for incline push-ups or drop to knees; brace core.',
      },
      {
        id: 'ex-rev-lunge',
        name: 'Reverse Lunges',
        repdbId: 'bodyweight-reverse-lunge',
        targetReps: '8–10 reps / leg',
        tempo: 'Alternating legs',
        notes: 'Step back softly and drive up through the front heel.',
      },
      {
        id: 'ex-glute-bridge',
        name: 'Glute Bridges',
        repdbId: 'glute-bridge',
        targetReps: '12–15 reps',
        tempo: 'Squeeze 1–2s at top',
        notes: 'Press through heels and lift hips without overarching your lower back.',
      },
      {
        id: 'ex-superman',
        name: 'Prone Cobra / Superman Hold',
        repdbId: 'superman',
        targetReps: '10 reps',
        tempo: 'Hold 2s at top',
        notes: 'Lift chest and arms gently, squeeze shoulder blades, hold 2 seconds.',
      },
      {
        id: 'ex-plank',
        name: 'Plank',
        repdbId: 'plank',
        targetReps: '20–30 seconds',
        durationSec: 30,
        tempo: 'Steady isometric hold',
        notes: 'Elbows under shoulders, glutes and core braced, steady breathing.',
      },
    ],
    cooldownItems: [
      {
        id: 'cd-calf',
        name: 'Calf Stretch',
        notes: '30s per side',
        repdbId: 'standing-calf-stretch',
      },
      {
        id: 'cd-quad',
        name: 'Thigh / Quad Stretch',
        notes: '30s per side',
        repdbId: 'standing-quad-stretch',
      },
      {
        id: 'cd-shoulder',
        name: 'Shoulder Stretch',
        notes: '30s per side',
        repdbId: 'cross-body-shoulder-stretch',
      },
    ],
  };
}

function createCardioDay(dayId) {
  return {
    id: dayId,
    shortLabel: DAY_META[dayId].shortLabel,
    label: DAY_META[dayId].label,
    type: 'cardio',
    title: 'Mini Stepper + Evening Walk',
    subtitle: '20–30 min Mini Stepper + relaxed evening walk',
    estimatedMinutes: 30,
    sets: 1,
    workSec: 1500,
    restSec: 0,
    restBetweenSetsSec: 0,
    warmupMinutes: 0,
    cooldownMinutes: 2,
    warmupItems: [],
    exercises: [
      {
        id: 'ex-stepper',
        name: 'Mini Stepper',
        repdbId: 'stair-climber',
        customIcon: 'footprints',
        targetReps: '20–30 minutes',
        durationSec: 1500,
        tempo: 'Steady conversational pace',
        notes: 'Low-impact cardio; launch the 20, 25, or 30 min timer.',
      },
      {
        id: 'ex-walk',
        name: 'Evening Walk',
        repdbId: 'walking',
        customIcon: 'footprints',
        targetReps: '20–30 minutes',
        durationSec: 1200,
        tempo: 'Relaxed brisk walk',
        notes: 'Great after dinner for digestion, steps, and recovery.',
      },
    ],
    cooldownItems: [
      {
        id: 'cd-calf',
        name: 'Calf Stretch',
        notes: '30s per side',
        repdbId: 'standing-calf-stretch',
      },
      {
        id: 'cd-quad',
        name: 'Thigh / Quad Stretch',
        notes: '30s per side',
        repdbId: 'standing-quad-stretch',
      },
    ],
  };
}

function createRecoveryDay(dayId) {
  return {
    id: dayId,
    shortLabel: DAY_META[dayId].shortLabel,
    label: DAY_META[dayId].label,
    type: 'recovery',
    title: 'Active Recovery',
    subtitle: 'Light stretching, mobility, or an easy walk',
    estimatedMinutes: 20,
    sets: 1,
    workSec: 300,
    restSec: 15,
    restBetweenSetsSec: 0,
    warmupMinutes: 0,
    cooldownMinutes: 0,
    warmupItems: [],
    exercises: [
      {
        id: 'ex-rec-walk',
        name: 'Easy Recovery Walk',
        repdbId: 'walking',
        customIcon: 'footprints',
        targetReps: '15–20 minutes',
        durationSec: 900,
        tempo: 'Gentle pace',
        notes: 'Keep heart rate easy and enjoy moving.',
      },
      {
        id: 'ex-rec-stretch',
        name: "World's Greatest Stretch",
        repdbId: 'worlds-greatest-stretch',
        targetReps: '5 / side',
        durationSec: 120,
        tempo: 'Slow & deep breathing',
        notes: 'Opens hips, hamstrings, and thoracic spine.',
      },
      {
        id: 'ex-rec-catcow',
        name: 'Cat-Cow Mobility',
        repdbId: 'cat-cow',
        targetReps: '8–10 slow cycles',
        durationSec: 90,
        tempo: 'Match breath',
        notes: 'Gentle spine mobility.',
      },
      {
        id: 'ex-rec-child',
        name: "Child's Pose",
        repdbId: 'childs-pose',
        targetReps: '60s hold',
        durationSec: 60,
        tempo: 'Relax shoulders & back',
        notes: 'Deep nasal breathing to unwind.',
      },
    ],
    cooldownItems: [],
  };
}

function createRestDay(dayId) {
  return {
    id: dayId,
    shortLabel: DAY_META[dayId].shortLabel,
    label: DAY_META[dayId].label,
    type: 'rest',
    title: 'Complete Rest',
    subtitle: 'Full recovery day — hydrate, sleep well, recharge',
    estimatedMinutes: 0,
    sets: 0,
    workSec: 0,
    restSec: 0,
    restBetweenSetsSec: 0,
    warmupMinutes: 0,
    cooldownMinutes: 0,
    warmupItems: [],
    exercises: [],
    cooldownItems: [],
  };
}

/**
 * Creates a fresh default 7-day low-impact home fat-loss workout plan.
 */
export function createDefaultWeeklyPlan() {
  return {
    version: 1,
    name: 'Low-Impact Home Fat-Loss Plan',
    updatedAt: new Date().toISOString(),
    progressionLevel: 1,
    days: {
      mon: createStrengthDay('mon'),
      tue: createCardioDay('tue'),
      wed: createStrengthDay('wed'),
      thu: createCardioDay('thu'),
      fri: createStrengthDay('fri'),
      sat: createRecoveryDay('sat'),
      sun: createRestDay('sun'),
    },
    progressionTips: [
      {
        id: 'tip-tempo',
        title: 'Slow the tempo',
        detail: 'Lower down for 3 seconds to increase difficulty without extra gear.',
      },
      {
        id: 'tip-volume',
        title: 'Add volume',
        detail:
          'Once 3 sets feel easy, add 2 reps per exercise or shorten rest to 15–30 seconds.',
      },
    ],
  };
}
