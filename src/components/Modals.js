import { icon } from '../lib/icons.js';
import { REPDB_ATTRIBUTION } from '../data/repdbConfig.js';
import { esc, formatHumanTag, renderExerciseImage } from './uiHelpers.js';

function renderTagList(items, badgeClass = 'badge badge-neutral') {
  if (!Array.isArray(items) || items.length === 0) return '';
  return items
    .map(
      (item) =>
        `<span class="${esc(badgeClass)}">${esc(formatHumanTag(item))}</span>`,
    )
    .join('');
}

/**
 * Renders an accessible modal dialog displaying full RepDB exercise details:
 * 512px flat illustration, metadata badges, primary/secondary muscles,
 * step-by-step instructions, coaching tips, and RepDB attribution footer.
 *
 * Emitted data-action attributes:
 * - `data-action="close-modal"` (on backdrop and X/Close buttons; inner panel has `data-action="noop"` so clicks inside the panel do not bubble to backdrop)
 *
 * @param {Record<string, any> | null | undefined} repdbExercise
 * @returns {string}
 */
export function renderExerciseDetailModal(repdbExercise) {
  if (!repdbExercise) return '';

  const primaryMuscles = Array.isArray(repdbExercise.primaryMuscles)
    ? repdbExercise.primaryMuscles
    : [];
  const secondaryMuscles = Array.isArray(repdbExercise.secondaryMuscles)
    ? repdbExercise.secondaryMuscles
    : [];
  const instructions = Array.isArray(repdbExercise.instructions)
    ? repdbExercise.instructions
    : [];
  const tips = Array.isArray(repdbExercise.tips) ? repdbExercise.tips : [];

  return `
    <div
      class="modal-backdrop"
      data-action="close-modal"
      data-modal-backdrop="true"
      role="presentation"
    >
      <div
        class="modal-panel"
        data-action="noop"
        role="dialog"
        aria-modal="true"
        aria-labelledby="exercise-detail-title"
      >
        <div class="modal-header">
          <h2 id="exercise-detail-title" class="modal-title">${esc(repdbExercise.name)}</h2>
          <button
            type="button"
            class="btn btn-ghost btn-icon btn-sm"
            data-action="close-modal"
            aria-label="Close exercise details"
          >
            ${icon('x', 'icon-sm')}
          </button>
        </div>

        <div class="modal-body stack-md">
          <div style="display:flex;justify-content:center">
            ${renderExerciseImage(repdbExercise, null, {
              className: 'exercise-thumb',
              size: 'xl',
            })}
          </div>

          <div class="exercise-meta" style="justify-content:center;margin-top:0">
            ${
              repdbExercise.bodyPart
                ? `<span class="badge badge-strength">${esc(formatHumanTag(repdbExercise.bodyPart))}</span>`
                : ''
            }
            ${
              repdbExercise.difficulty
                ? `<span class="badge badge-neutral">${esc(formatHumanTag(repdbExercise.difficulty))}</span>`
                : ''
            }
            ${
              repdbExercise.category
                ? `<span class="badge badge-neutral">${esc(formatHumanTag(repdbExercise.category))}</span>`
                : ''
            }
            ${
              repdbExercise.isBodyweight
                ? `<span class="badge badge-success">${icon('check', 'icon-xs')} Bodyweight</span>`
                : ''
            }
            ${
              repdbExercise.isUnilateral
                ? `<span class="badge badge-cardio">Unilateral</span>`
                : ''
            }
          </div>

          ${
            repdbExercise.description
              ? `<p style="margin:0;color:var(--text-muted);font-size:0.92rem">${esc(repdbExercise.description)}</p>`
              : ''
          }

          ${
            primaryMuscles.length > 0 || secondaryMuscles.length > 0
              ? `
                <div class="stack-sm">
                  <h3 class="section-title" style="font-size:0.92rem">Target Muscles</h3>
                  ${
                    primaryMuscles.length > 0
                      ? `<div class="stack-sm" style="gap:0.35rem">
                          <span class="field-label">Primary</span>
                          <div class="repdb-tags">${renderTagList(primaryMuscles, 'badge badge-primary')}</div>
                        </div>`
                      : ''
                  }
                  ${
                    secondaryMuscles.length > 0
                      ? `<div class="stack-sm" style="gap:0.35rem">
                          <span class="field-label">Secondary</span>
                          <div class="repdb-tags">${renderTagList(secondaryMuscles, 'badge badge-neutral')}</div>
                        </div>`
                      : ''
                  }
                </div>
              `
              : ''
          }

          ${
            instructions.length > 0
              ? `
                <div class="stack-sm">
                  <h3 class="section-title" style="font-size:0.92rem">Step-by-Step Instructions</h3>
                  <ol style="margin:0;padding-left:1.25rem;display:flex;flex-direction:column;gap:0.45rem;font-size:0.9rem;color:var(--text-muted)">
                    ${instructions.map((step) => `<li>${esc(step)}</li>`).join('')}
                  </ol>
                </div>
              `
              : ''
          }

          ${
            tips.length > 0
              ? `
                <div class="stack-sm">
                  <h3 class="section-title" style="font-size:0.92rem">Coaching Tips</h3>
                  <ul style="margin:0;padding-left:1.25rem;display:flex;flex-direction:column;gap:0.4rem;font-size:0.88rem;color:var(--text-muted)">
                    ${tips.map((tip) => `<li>${esc(tip)}</li>`).join('')}
                  </ul>
                </div>
              `
              : ''
          }
        </div>

        <div class="modal-footer" style="justify-content:space-between">
          <a
            href="${esc(REPDB_ATTRIBUTION.url)}"
            target="_blank"
            rel="noopener noreferrer"
            style="display:inline-flex;align-items:center;gap:0.3rem;font-size:0.8rem"
          >
            <span>${esc(REPDB_ATTRIBUTION.text)}</span>
            ${icon('external-link', 'icon-xs')}
          </a>
          <button type="button" class="btn btn-secondary btn-sm" data-action="close-modal">
            Close
          </button>
        </div>
      </div>
    </div>
  `;
}

const THEME_OPTIONS = [
  { id: 'light', label: 'Light', iconName: 'sun' },
  { id: 'dark', label: 'Dark', iconName: 'moon' },
  { id: 'system', label: 'System', iconName: 'monitor' },
];

/**
 * Renders an accessible Settings & Backup modal dialog.
 *
 * Emitted data-action attributes / element IDs:
 * - `data-action="close-modal"` (backdrop & X/Done buttons; panel uses `data-action="noop"`)
 * - `data-action="set-theme"` with `data-theme="light" | "dark" | "system"`
 * - `data-action="toggle-setting"` with `data-setting="soundEnabled" | "voiceEnabled" | "wakeLockEnabled"`
 * - `data-action="export-backup"`
 * - `<input type="file" id="import-backup-input" class="sr-only" accept="application/json,.json" />`
 * - `data-action="reset-plan"`
 *
 * @param {{
 *   settings?: {
 *     theme?: 'light' | 'dark' | 'system',
 *     cues?: {
 *       soundEnabled?: boolean,
 *       voiceEnabled?: boolean,
 *       wakeLockEnabled?: boolean
 *     }
 *   },
 *   stats?: {
 *     completedThisWeek?: number,
 *     currentStreak?: number,
 *     totalSessions?: number
 *   }
 * }} params
 * @returns {string}
 */
export function renderSettingsModal({ settings = {}, stats = {} } = {}) {
  const currentTheme = settings?.theme || 'system';
  const cues = settings?.cues || {};
  const soundEnabled = cues.soundEnabled !== false;
  const voiceEnabled = cues.voiceEnabled !== false;
  const wakeLockEnabled = cues.wakeLockEnabled !== false;

  const totalSessions = Number(stats?.totalSessions) || 0;
  const currentStreak = Number(stats?.currentStreak) || 0;

  const themeButtonsHtml = THEME_OPTIONS.map((opt) => {
    const isActive = currentTheme === opt.id;
    return `
      <button
        type="button"
        class="mode-tab${isActive ? ' is-active' : ''}"
        data-action="set-theme"
        data-theme="${esc(opt.id)}"
        aria-pressed="${isActive ? 'true' : 'false'}"
        style="display:inline-flex;align-items:center;justify-content:center;gap:0.4rem"
      >
        ${icon(opt.iconName, 'icon-xs')}
        <span>${esc(opt.label)}</span>
      </button>
    `;
  }).join('');

  return `
    <div
      class="modal-backdrop"
      data-action="close-modal"
      data-modal-backdrop="true"
      role="presentation"
    >
      <div
        class="modal-panel"
        data-action="noop"
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-modal-title"
      >
        <div class="modal-header">
          <h2 id="settings-modal-title" class="modal-title" style="display:inline-flex;align-items:center;gap:0.5rem">
            ${icon('settings', 'icon-sm')}
            <span>Settings &amp; Backup</span>
          </h2>
          <button
            type="button"
            class="btn btn-ghost btn-icon btn-sm"
            data-action="close-modal"
            aria-label="Close settings"
          >
            ${icon('x', 'icon-sm')}
          </button>
        </div>

        <div class="modal-body stack-lg">
          <section class="stack-sm" aria-label="Appearance">
            <h3 class="section-title" style="font-size:0.95rem">Appearance</h3>
            <p class="exercise-notes" style="margin:0">
              Switch between light studio, dark slate, or follow your device preference.
            </p>
            <div class="mode-tabs" role="group" aria-label="Theme preference" style="margin-bottom:0">
              ${themeButtonsHtml}
            </div>
          </section>

          <section class="stack-sm" aria-label="Timer cue defaults">
            <h3 class="section-title" style="font-size:0.95rem">Timer Cues &amp; Display</h3>
            <div class="stack-sm">
              <label class="checklist-item" style="justify-content:space-between;cursor:pointer">
                <span style="display:flex;align-items:center;gap:0.65rem;min-width:0">
                  ${icon('volume', 'icon-sm')}
                  <span>
                    <span class="checklist-item-name" style="display:block">Sound Beeps</span>
                    <span class="checklist-item-notes" style="display:block">Countdown ticks and phase transition tones</span>
                  </span>
                </span>
                <input
                  type="checkbox"
                  data-action="toggle-setting"
                  data-setting="soundEnabled"
                  ${soundEnabled ? 'checked' : ''}
                />
              </label>

              <label class="checklist-item" style="justify-content:space-between;cursor:pointer">
                <span style="display:flex;align-items:center;gap:0.65rem;min-width:0">
                  ${icon('mic', 'icon-sm')}
                  <span>
                    <span class="checklist-item-name" style="display:block">Voice Callouts</span>
                    <span class="checklist-item-notes" style="display:block">Spoken exercise names and work/rest cues</span>
                  </span>
                </span>
                <input
                  type="checkbox"
                  data-action="toggle-setting"
                  data-setting="voiceEnabled"
                  ${voiceEnabled ? 'checked' : ''}
                />
              </label>

              <label class="checklist-item" style="justify-content:space-between;cursor:pointer">
                <span style="display:flex;align-items:center;gap:0.65rem;min-width:0">
                  ${icon('lock', 'icon-sm')}
                  <span>
                    <span class="checklist-item-name" style="display:block">Keep Screen Awake</span>
                    <span class="checklist-item-notes" style="display:block">Prevent screen sleep while timers are active</span>
                  </span>
                </span>
                <input
                  type="checkbox"
                  data-action="toggle-setting"
                  data-setting="wakeLockEnabled"
                  ${wakeLockEnabled ? 'checked' : ''}
                />
              </label>
            </div>
          </section>

          <section class="stack-sm" aria-label="Backup and portability">
            <h3 class="section-title" style="font-size:0.95rem">Backup &amp; Portability</h3>
            <p class="exercise-notes" style="margin:0">
              All workouts and history stay private in your browser (${totalSessions} logged ${totalSessions === 1 ? 'session' : 'sessions'}, ${currentStreak}-day streak).
              Export a JSON backup anytime to move between devices.
            </p>
            <div class="hero-actions">
              <button
                type="button"
                class="btn btn-secondary btn-sm"
                data-action="export-backup"
              >
                ${icon('download', 'icon-sm')}
                <span>Export JSON Backup</span>
              </button>

              <label class="btn btn-secondary btn-sm" for="import-backup-input" style="cursor:pointer">
                ${icon('upload', 'icon-sm')}
                <span>Import JSON Backup</span>
                <input
                  type="file"
                  id="import-backup-input"
                  class="sr-only"
                  accept="application/json,.json"
                />
              </label>
            </div>

            <div style="padding-top:0.5rem;border-top:1px dashed var(--border)">
              <button
                type="button"
                class="btn btn-danger btn-sm"
                data-action="reset-plan"
              >
                ${icon('refresh', 'icon-sm')}
                <span>Reset to Default 7-Day Plan</span>
              </button>
            </div>
          </section>
        </div>

        <div class="modal-footer" style="justify-content:space-between">
          <a
            href="${esc(REPDB_ATTRIBUTION.url)}"
            target="_blank"
            rel="noopener noreferrer"
            style="display:inline-flex;align-items:center;gap:0.3rem;font-size:0.8rem"
          >
            <span>${esc(REPDB_ATTRIBUTION.text)}</span>
            ${icon('external-link', 'icon-xs')}
          </a>
          <button type="button" class="btn btn-primary btn-sm" data-action="close-modal">
            Done
          </button>
        </div>
      </div>
    </div>
  `;
}
