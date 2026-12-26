import { icon } from '../lib/icons.js';
import { esc } from './uiHelpers.js';

const LEVEL_UP_ACTIONS = [
  {
    progression: 'add_reps',
    label: '+2 Reps',
    hint: 'Add 2 reps (or +5s holds) across Mon/Wed/Fri',
    iconName: 'plus',
  },
  {
    progression: 'add_set',
    label: '+1 Set',
    hint: 'Add 1 set (up to 5 sets) across strength days',
    iconName: 'dumbbell',
  },
  {
    progression: 'tighten_rest',
    label: '-5s Rest',
    hint: 'Trim rest intervals by 5s across strength days',
    iconName: 'timer',
  },
  {
    progression: 'slow_tempo',
    label: '3s Tempo',
    hint: 'Upgrade cues to a controlled 3s lowering phase',
    iconName: 'zap',
  },
];

/**
 * Renders the Progression Tips & One-Click Level Up card.
 *
 * Emitted data-action attributes:
 * - `data-action="level-up"` with `data-progression="add_reps" | "add_set" | "tighten_rest" | "slow_tempo"`
 *
 * @param {{ plan: Record<string, any> }} params
 * @returns {string}
 */
export function renderProgressionCard({ plan }) {
  const level = Number(plan?.progressionLevel) || 1;
  const tips = Array.isArray(plan?.progressionTips) ? plan.progressionTips : [];

  const tipsHtml =
    tips.length > 0
      ? `
        <div class="progression-tips">
          ${tips
            .map(
              (tip) => `
                <div class="progression-tip">
                  <div class="progression-tip-title">${esc(tip.title)}</div>
                  <p class="progression-tip-detail">${esc(tip.detail)}</p>
                </div>
              `,
            )
            .join('')}
        </div>
      `
      : '';

  const buttonsHtml = LEVEL_UP_ACTIONS.map(
    (act) => `
      <button
        type="button"
        class="btn btn-secondary btn-sm"
        data-action="level-up"
        data-progression="${esc(act.progression)}"
        title="${esc(act.hint)}"
      >
        ${icon(act.iconName, 'icon-xs')}
        <span>${esc(act.label)}</span>
      </button>
    `,
  ).join('');

  return `
    <section class="progression-card" aria-label="Progression and level up">
      <div class="progression-header">
        <div>
          <h3 class="section-title">
            ${icon('sparkles', 'icon-sm')}
            <span>Progression &amp; Level Up</span>
          </h3>
          <p class="progression-tip-detail" style="margin-top:0.2rem">
            Apply progressive overload across Mon / Wed / Fri strength days
          </p>
        </div>
        <span class="badge badge-primary">
          ${icon('award', 'icon-xs')}
          Level ${level}
        </span>
      </div>

      ${tipsHtml}

      <div>
        <div class="field-label" style="margin-bottom:0.5rem">One-Click Level Up</div>
        <div class="progression-actions" role="group" aria-label="One-click progression actions">
          ${buttonsHtml}
        </div>
      </div>
    </section>
  `;
}
