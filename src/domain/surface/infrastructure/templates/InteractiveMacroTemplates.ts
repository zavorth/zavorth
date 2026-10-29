/**
 * InteractiveMacroTemplates.ts
 *
 * Declarative Macro-Templates for Evolution 3 (Universal Bidirectional Bridge).
 * Generates structured, responsive, accessible interactive UI widgets:
 * - Quiz: Multiple choice questions with immediate feedback and hidden intent dispatch
 * - Simulator: Parameter controls with instant model recalculation
 * - Slider: Continuous real-time value updates and state synchronization
 * - Interactive Form: Validated multi-field submission with reactive state
 */

import { PRISM_CHANNELS } from '../../../../contracts/surface/PrismBridgeContract.js';

export interface QuizOption {
  readonly id: string;
  readonly label: string;
  readonly isCorrect?: boolean;
}

export interface QuizMacroProps {
  readonly token: string;
  readonly question: string;
  readonly options: readonly QuizOption[];
  readonly explanation?: string;
}

export interface SimulatorMacroProps {
  readonly token: string;
  readonly title: string;
  readonly variables: readonly { readonly name: string; readonly defaultVal: number; readonly unit?: string }[];
  readonly formulaDescription: string;
}

export interface SliderMacroProps {
  readonly token: string;
  readonly label: string;
  readonly min: number;
  readonly max: number;
  readonly step: number;
  readonly initialValue: number;
  readonly unit?: string;
}

export interface FormMacroProps {
  readonly token: string;
  readonly title: string;
  readonly fields: readonly { readonly name: string; readonly label: string; readonly type: 'text' | 'number' | 'email' }[];
  readonly submitLabel?: string;
}

export class InteractiveMacroTemplates {
  public static renderQuiz(props: QuizMacroProps): { html: string; css: string; script: string } {
    const optionsHtml = props.options
      .map(
        (opt, idx) => `
        <button class="macro-quiz-opt" data-opt-id="${opt.id}" data-correct="${opt.isCorrect ? 'true' : 'false'}" tabindex="0">
          <span class="macro-opt-index">${String.fromCharCode(65 + idx)}</span>
          <span class="macro-opt-label">${opt.label}</span>
        </button>
      `,
      )
      .join('');

    const html = `
      <div class="macro-widget macro-quiz" data-token="${props.token}">
        <h3 class="macro-quiz-title">${props.question}</h3>
        <div class="macro-quiz-options">
          ${optionsHtml}
        </div>
        <div class="macro-quiz-feedback" style="display:none;"></div>
      </div>
    `;

    const css = `
      .macro-widget { font-family: inherit; color: var(--ui-text-primary, #c9d1d9); padding: 12px; }
      .macro-quiz-title { margin-top: 0; font-size: 15px; font-weight: 600; }
      .macro-quiz-options { display: flex; flex-direction: column; gap: 8px; margin-top: 10px; }
      .macro-quiz-opt { display: flex; align-items: center; gap: 10px; padding: 8px 12px; border: 1px solid var(--ui-border, #30363d); border-radius: 6px; background: var(--ui-bg-subtle, #161b22); color: inherit; cursor: pointer; text-align: left; transition: background 0.15s ease; }
      .macro-quiz-opt:hover { background: var(--ui-bg-hover, #21262d); }
      .macro-opt-index { font-weight: 700; width: 20px; color: var(--ui-text-accent, #58a6ff); }
      .macro-quiz-opt.selected-correct { border-color: #2ea043; background: rgba(46, 160, 67, 0.15); }
      .macro-quiz-opt.selected-wrong { border-color: #da3633; background: rgba(218, 54, 51, 0.15); }
    `;

    const script = `
      (function() {
        const root = document.querySelector('.macro-quiz[data-token="${props.token}"]');
        if (!root) return;
        const buttons = root.querySelectorAll('.macro-quiz-opt');
        buttons.forEach(btn => {
          btn.addEventListener('click', function() {
            const optId = this.getAttribute('data-opt-id');
            const isCorrect = this.getAttribute('data-correct') === 'true';
            buttons.forEach(b => b.classList.remove('selected-correct', 'selected-wrong'));
            this.classList.add(isCorrect ? 'selected-correct' : 'selected-wrong');
            window.parent.postMessage({
              type: '${PRISM_CHANNELS.STATE_SYNC}',
              token: '${props.token}',
              patch: { selectedOption: optId, correct: isCorrect }
            }, '*');
            window.parent.postMessage({
              type: '${PRISM_CHANNELS.INTENT}',
              token: '${props.token}',
              prompt: 'Answered ' + optId + ' (' + (isCorrect ? 'correct' : 'incorrect') + ')',
              displayKind: 'hidden'
            }, '*');
          });
        });
      })();
    `;

    return { html, css, script };
  }

  public static renderSimulator(props: SimulatorMacroProps): { html: string; css: string; script: string } {
    const inputsHtml = props.variables
      .map(
        (v) => `
        <div class="macro-sim-field">
          <label>${v.name}${v.unit ? ' (' + v.unit + ')' : ''}</label>
          <input type="number" class="macro-sim-input" data-var="${v.name}" value="${v.defaultVal}" />
        </div>
      `,
      )
      .join('');

    const html = `
      <div class="macro-widget macro-simulator" data-token="${props.token}">
        <h3 class="macro-sim-title">${props.title}</h3>
        <p class="macro-sim-desc">${props.formulaDescription}</p>
        <div class="macro-sim-grid">${inputsHtml}</div>
        <button class="macro-sim-btn" tabindex="0">Recalculate Scenario</button>
      </div>
    `;

    const css = `
      .macro-sim-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(120px, 1fr)); gap: 10px; margin: 12px 0; }
      .macro-sim-field { display: flex; flex-direction: column; gap: 4px; font-size: 13px; }
      .macro-sim-input { background: var(--ui-bg-editor, #0d1117); border: 1px solid var(--ui-border, #30363d); color: inherit; padding: 6px; border-radius: 4px; }
      .macro-sim-btn { background: #238636; color: #fff; border: none; padding: 8px 14px; border-radius: 6px; cursor: pointer; font-weight: 600; margin-top: 8px; }
      .macro-sim-btn:hover { background: #2ea043; }
    `;

    const script = `
      (function() {
        const root = document.querySelector('.macro-simulator[data-token="${props.token}"]');
        if (!root) return;
        const btn = root.querySelector('.macro-sim-btn');
        btn.addEventListener('click', function() {
          const values = {};
          root.querySelectorAll('.macro-sim-input').forEach(input => {
            values[input.getAttribute('data-var')] = parseFloat(input.value) || 0;
          });
          window.parent.postMessage({
            type: '${PRISM_CHANNELS.STATE_SYNC}',
            token: '${props.token}',
            patch: { inputs: values, recalculatedAt: Date.now() }
          }, '*');
          window.parent.postMessage({
            type: '${PRISM_CHANNELS.INTENT}',
            token: '${props.token}',
            prompt: '/simulate ' + JSON.stringify(values),
            displayKind: 'hidden'
          }, '*');
        });
      })();
    `;

    return { html, css, script };
  }

  public static renderSlider(props: SliderMacroProps): { html: string; css: string; script: string } {
    const html = `
      <div class="macro-widget macro-slider" data-token="${props.token}">
        <div class="macro-slider-header">
          <label>${props.label}</label>
          <span class="macro-slider-val">${props.initialValue}${props.unit ? ' ' + props.unit : ''}</span>
        </div>
        <input type="range" class="macro-slider-range" min="${props.min}" max="${props.max}" step="${props.step}" value="${props.initialValue}" />
      </div>
    `;

    const css = `
      .macro-slider-header { display: flex; justify-content: space-between; font-weight: 600; font-size: 13px; margin-bottom: 6px; }
      .macro-slider-range { width: 100%; cursor: pointer; }
    `;

    const script = `
      (function() {
        const root = document.querySelector('.macro-slider[data-token="${props.token}"]');
        if (!root) return;
        const range = root.querySelector('.macro-slider-range');
        const valDisplay = root.querySelector('.macro-slider-val');
        const unit = '${props.unit ? ' ' + props.unit : ''}';
        range.addEventListener('input', function() {
          const val = parseFloat(this.value);
          valDisplay.textContent = val + unit;
          window.parent.postMessage({
            type: '${PRISM_CHANNELS.STATE_SYNC}',
            token: '${props.token}',
            patch: { value: val }
          }, '*');
        });
      })();
    `;

    return { html, css, script };
  }

  public static renderInteractiveForm(props: FormMacroProps): { html: string; css: string; script: string } {
    const fieldsHtml = props.fields
      .map(
        (f) => `
        <div class="macro-form-field">
          <label>${f.label}</label>
          <input type="${f.type}" name="${f.name}" class="macro-form-input" required />
        </div>
      `,
      )
      .join('');

    const html = `
      <form class="macro-widget macro-form" data-token="${props.token}">
        <h3 class="macro-form-title">${props.title}</h3>
        ${fieldsHtml}
        <button type="submit" class="macro-form-submit">${props.submitLabel || 'Submit'}</button>
      </form>
    `;

    const css = `
      .macro-form-field { display: flex; flex-direction: column; gap: 4px; margin-bottom: 8px; font-size: 13px; }
      .macro-form-input { background: var(--ui-bg-editor, #0d1117); border: 1px solid var(--ui-border, #30363d); color: inherit; padding: 6px; border-radius: 4px; }
      .macro-form-submit { background: #1f6feb; color: #fff; border: none; padding: 8px 14px; border-radius: 6px; cursor: pointer; font-weight: 600; margin-top: 6px; }
      .macro-form-submit:hover { background: #388bfd; }
    `;

    const script = `
      (function() {
        const form = document.querySelector('.macro-form[data-token="${props.token}"]');
        if (!form) return;
        form.addEventListener('submit', function(e) {
          e.preventDefault();
          const formData = new FormData(form);
          const entries = {};
          formData.forEach((val, key) => { entries[key] = val; });
          window.parent.postMessage({
            type: '${PRISM_CHANNELS.STATE_SYNC}',
            token: '${props.token}',
            patch: { submittedValues: entries, submittedAt: Date.now() }
          }, '*');
          window.parent.postMessage({
            type: '${PRISM_CHANNELS.INTENT}',
            token: '${props.token}',
            prompt: '/form-submit ' + JSON.stringify(entries),
            displayKind: 'hidden'
          }, '*');
        });
      })();
    `;

    return { html, css, script };
  }
}
