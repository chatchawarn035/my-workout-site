import { icon } from '../lib/icons.js';
import { esc } from './uiHelpers.js';

const CUSTOM_ICON_CHOICES = [
  { id: 'footprints', label: 'Cardio / Walk' },
  { id: 'dumbbell', label: 'Strength' },
  { id: 'flame', label: 'HIIT / Burn' },
  { id: 'heart', label: 'Mobility / Yoga' },
  { id: 'zap', label: 'Power / Drill' },
  { id: 'clock', label: 'Timed Hold' },
];

const QUICK_DURATION_CHIPS = [
  { label: '30s', sec: 30, reps: '30 seconds' },
  { label: '60s', sec: 60, reps: '60 seconds' },
  { label: '15 min', sec: 900, reps: '15 minutes' },
  { label: '20 min', sec: 1200, reps: '20 minutes' },
  { label: '30 min', sec: 1800, reps: '30 minutes' },
];

/**
 * Renders the Custom Exercise Modal allowing users to add any custom movement
 * (e.g., Mini Stepper, Jump Rope, Yoga Flow, Evening Walk) to the active day.
 *
 * Emitted hooks for src/main.js:
 * - Form `#custom-exercise-form` with `data-day-id`
 * - Close backdrop/buttons with `data-action="close-modal"` (panel uses `data-action="noop"`)
 * - Icon buttons with `data-action="pick-custom-icon"` (`data-icon`)
 * - Quick duration preset chips with `data-action="custom-duration-chip"` (`data-sec`, `data-reps`)
 *
 * @param {{ dayLabel?: string, dayId?: string }} params
 * @returns {string}
 */
export function renderCustomExerciseModal({ dayLabel = 'Selected Day', dayId = '' } = {}) {
  const iconPickerHtml = CUSTOM_ICON_CHOICES.map(
    (choice, idx) => `
      <button
        type="button"
        class="icon-picker-btn${idx === 0 ? ' is-selected' : ''}"
        data-action="pick-custom-icon"
        data-icon="${esc(choice.id)}"
        aria-pressed="${idx === 0 ? 'true' : 'false'}"
        title="${esc(choice.label)}"
        aria-label="${esc(choice.label)}"
      >
        ${icon(choice.id, 'icon-md')}
      </button>
    `,
  ).join('');

  const durationChipsHtml = QUICK_DURATION_CHIPS.map(
    (chip) => `
      <button
        type="button"
        class="preset-chip"
        data-action="custom-duration-chip"
        data-sec="${chip.sec}"
        data-reps="${esc(chip.reps)}"
      >${esc(chip.label)}</button>
    `,
  ).join('');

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
        aria-labelledby="custom-exercise-modal-title"
      >
        <div class="modal-header">
          <div>
            <h2 id="custom-exercise-modal-title" class="modal-title">Add Custom Exercise</h2>
            <p style="font-size: 0.82rem; color: var(--text-subtle); margin: 0.15rem 0 0;">
              Adding to <strong>${esc(dayLabel)}</strong>
            </p>
          </div>
          <button
            type="button"
            class="btn btn-ghost btn-icon"
            data-action="close-modal"
            aria-label="Close modal"
          >${icon('x', 'icon-md')}</button>
        </div>

        <form id="custom-exercise-form" data-day-id="${esc(dayId)}" style="display: flex; flex-direction: column; flex: 1; min-height: 0;">
          <div class="modal-body stack-md">
            <div class="field">
              <label class="field-label" for="custom-ex-name">Exercise Name <span aria-hidden="true">*</span></label>
              <input
                id="custom-ex-name"
                name="name"
                type="text"
                class="input"
                required
                maxlength="80"
                placeholder="e.g. Mini Stepper, Jump Rope, Yoga Flow, Evening Walk"
                autocomplete="off"
              />
            </div>

            <div class="field">
              <span class="field-label">Icon</span>
              <input type="hidden" name="customIcon" id="custom-ex-icon-input" value="footprints" />
              <div class="icon-picker" role="group" aria-label="Choose custom icon">
                ${iconPickerHtml}
              </div>
            </div>

            <div class="form-grid">
              <div class="field">
                <label class="field-label" for="custom-ex-reps">Target Reps / Duration</label>
                <input
                  id="custom-ex-reps"
                  name="targetReps"
                  type="text"
                  class="input"
                  maxlength="60"
                  placeholder="e.g. 20–30 min or 12 reps"
                />
              </div>

              <div class="field">
                <label class="field-label" for="custom-ex-duration">Duration in Seconds (optional)</label>
                <input
                  id="custom-ex-duration"
                  name="durationSec"
                  type="number"
                  min="0"
                  max="7200"
                  step="5"
                  class="input"
                  placeholder="e.g. 1200 for 20 min"
                />
              </div>
            </div>

            <div class="preset-chips" style="margin-bottom: 0;" aria-label="Quick duration presets">
              <span class="cardio-presets-label" style="align-self: center;">Quick fill:</span>
              ${durationChipsHtml}
            </div>

            <div class="field">
              <label class="field-label" for="custom-ex-tempo">Tempo / Form Cue</label>
              <input
                id="custom-ex-tempo"
                name="tempo"
                type="text"
                class="input"
                maxlength="80"
                placeholder="e.g. Steady conversational pace or 3s slow lower"
              />
            </div>

            <div class="field">
              <label class="field-label" for="custom-ex-notes">Notes</label>
              <textarea
                id="custom-ex-notes"
                name="notes"
                rows="2"
                class="textarea"
                maxlength="240"
                placeholder="Optional coaching cues, posture reminders, or equipment details"
              ></textarea>
            </div>
          </div>

          <div class="modal-footer">
            <button type="button" class="btn btn-ghost" data-action="close-modal">Cancel</button>
            <button type="submit" class="btn btn-primary">
              ${icon('plus', 'icon-sm')} Add to ${esc(dayLabel)}
            </button>
          </div>
        </form>
      </div>
    </div>
  `;
}
