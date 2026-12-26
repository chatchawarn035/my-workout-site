# My Workout Studio

A clean, zero-build weekly workout planner, routine designer, 708-exercise browser, and guided interval timer built with Modern ES Modules and Modern CSS — no npm dependencies or bundler required.

**Live Site:** [https://chatchawarn035.github.io/my-workout-site/](https://chatchawarn035.github.io/my-workout-site/)

## Features

- **Weekly Planner**: 7-day training overview covering low-impact full-body strength circuits (Mon/Wed/Fri), Mini Stepper & Evening Walk cardio (Tue/Thu), Active Recovery (Sat), and Rest (Sun), with weekly completion tracking and streaks.
- **Guided Workout Player**: Full-screen timed session runner with circular SVG countdown ring, phase-coded visuals (warm-up, work, rest, set recovery, cool-down), interactive warm-up/cool-down checklists, "Up Next" previews, Web Audio cues, Web Speech callouts, and Screen Wake Lock.
- **Quick Standalone Timer**: Countdown, Interval, and Stopwatch modes with one-tap presets (`20m / 25m / 30m Mini Stepper`, `45s / 15s Circuit`, `30s Plank Hold`, `2m Cool-down`).
- **Workout Designer & RepDB Browser**: Customize any day's sets, work/rest intervals, exercises, and checklists; search and add from 708 RepDB exercises with body-part, difficulty, and bodyweight-only filters, or add custom movements.
- **One-Click Progression**: Level up your strength days (`+2 Reps`, `+1 Set`, `-5s Rest`, `3s Tempo`).
- **Local-First & Portable**: Persists plans, completion history, and settings in `localStorage` with JSON backup export/import and flicker-free Light/Dark/System themes.

## Local Development

Requires **Node.js 22+**. No `npm install` needed.

```bash
# Run unit tests (Node 22 built-in test runner)
npm test

# Start the zero-dependency local static server (default: http://127.0.0.1:4173)
npm run serve

# Refresh the bundled English-only RepDB exercise dataset
npm run sync:repdb
```

## Deployment

Pushes to `main` automatically run `npm test`, assemble a clean `_site/` folder (`index.html`, `.nojekyll`, and `src/`), and deploy directly to GitHub Pages via [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml).

## Attribution

Exercise data by [RepDB](https://repdb.co).