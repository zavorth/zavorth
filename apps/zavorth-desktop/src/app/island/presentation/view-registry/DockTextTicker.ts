import type { AgentExecutionTask } from '../../domain/AgentExecutionTask';
import {
  clampScalar,
  createCubicBezierSolver,
  lerpScalar,
} from '../../motion/Interpolation';
import {
  createElement,
  createSvgIcon,
} from '../components/ElementBuilder';
import { DOCK_ICON_PATHS } from '../components/DockIcons';

const ROW_HEIGHT_PX = 22;
const TRANSITION_DURATION_MS = 380;
const MAX_QUEUE_DEPTH = 4;
const COMPLETED_SCALE_FACTOR = 11.5 / 13;
const TICKER_EASING = createCubicBezierSolver(0.4, 0, 0.2, 1);

interface TickerRowElement {
  container: HTMLElement;
  chevronIcon: SVGElement;
  checkIcon: SVGElement;
  shimmerLabel: HTMLElement;
  dimmedLabel: HTMLElement;
  textContent: string;
}

function constructTickerRow(): TickerRowElement {
  const chevronIcon = createSvgIcon(DOCK_ICON_PATHS.chevronRight, 9, { strokeWidth: 2.4 });
  const checkIcon = createSvgIcon(DOCK_ICON_PATHS.check, 8, { strokeWidth: 2.2 });
  checkIcon.style.color = '#454850';
  checkIcon.style.position = 'absolute';
  chevronIcon.style.position = 'absolute';

  const shimmerLabel = createElement('span', { class: 'z-dock-tick-text z-dock-tick-shimmer' });
  const dimmedLabel = createElement('span', {
    class: 'z-dock-tick-text',
    style: 'position:absolute;left:0;right:0;color:#6b7079',
  });

  const container = createElement(
    'div',
    { class: 'z-dock-ticker-row' },
    createElement('span', { class: 'z-dock-tick-icon', style: 'position:relative' }, chevronIcon, checkIcon),
    createElement('span', { style: 'position:relative;flex:1 1 auto;min-width:0' }, shimmerLabel, dimmedLabel),
  );

  return {
    container,
    chevronIcon,
    checkIcon,
    shimmerLabel,
    dimmedLabel,
    textContent: '',
  };
}

function applyTickerRowText(row: TickerRowElement, text: string): void {
  if (row.textContent === text) return;
  row.textContent = text;
  row.shimmerLabel.textContent = text;
  row.dimmedLabel.textContent = text;
}

function positionTickerRow(
  row: TickerRowElement,
  offsetY: number,
  phase: number,
  opacity: number,
): void {
  const scale = 1 - phase * (1 - COMPLETED_SCALE_FACTOR);
  row.container.style.transform = `translate(${-phase * 10}px, ${offsetY}px) scale(${scale})`;
  row.container.style.opacity = String(opacity);
  row.chevronIcon.style.opacity = String(clampScalar(1 - phase * 2, 0, 1));
  row.checkIcon.style.opacity = String(clampScalar(phase * 2 - 1, 0, 1));
  row.shimmerLabel.style.opacity = String(clampScalar(1 - phase * 1.6, 0, 1));
  row.dimmedLabel.style.opacity = String(clampScalar(phase * 2 - 0.4, 0, 1));
}

export class DockTextTicker {
  readonly element: HTMLElement;
  private readonly rowPrevious = constructTickerRow();
  private readonly rowActive = constructTickerRow();
  private readonly rowIncoming = constructTickerRow();
  private queuedSteps: string[] = [];
  private animationStartMs: number | null = null;
  private currentStepIndex = -1;

  constructor() {
    this.element = createElement(
      'div',
      { class: 'z-dock-ticker' },
      this.rowPrevious.container,
      this.rowActive.container,
      this.rowIncoming.container,
    );
    this.resetPositions();
  }

  private resetPositions(): void {
    positionTickerRow(this.rowPrevious, 0, 1, 1);
    positionTickerRow(this.rowActive, ROW_HEIGHT_PX, 0, 1);
    positionTickerRow(this.rowIncoming, ROW_HEIGHT_PX * 2, 0, 0);
  }

  get isAnimating(): boolean {
    return this.animationStartMs !== null || this.queuedSteps.length > 0;
  }

  syncTaskSteps(task: AgentExecutionTask | null): void {
    const steps = task && task.steps.length > 0 ? task.steps : ['Ready'];
    const targetIdx = task ? Math.max(0, steps.length - 1) : 0;

    if (this.currentStepIndex < 0) {
      this.currentStepIndex = targetIdx;
      applyTickerRowText(this.rowPrevious, targetIdx > 0 ? steps[targetIdx - 1] : '…');
      applyTickerRowText(this.rowActive, steps[targetIdx]);
      this.resetPositions();
      return;
    }

    if (targetIdx < this.currentStepIndex) {
      this.queuedSteps = [];
      this.animationStartMs = null;
      this.currentStepIndex = targetIdx;
      applyTickerRowText(this.rowPrevious, targetIdx > 0 ? steps[targetIdx - 1] : '…');
      applyTickerRowText(this.rowActive, steps[targetIdx]);
      this.resetPositions();
      return;
    }

    for (let i = this.currentStepIndex + 1; i <= targetIdx; i++) {
      this.queuedSteps.push(steps[i]);
    }
    this.currentStepIndex = targetIdx;
    if (this.queuedSteps.length > MAX_QUEUE_DEPTH) {
      this.queuedSteps = this.queuedSteps.slice(-MAX_QUEUE_DEPTH);
    }
  }

  updateFrame(nowTimestampMs: number): void {
    if (this.animationStartMs === null) {
      if (this.queuedSteps.length === 0) return;
      applyTickerRowText(this.rowIncoming, this.queuedSteps[0]);
      positionTickerRow(this.rowIncoming, ROW_HEIGHT_PX * 2, 0, 0);
      this.animationStartMs = nowTimestampMs;
    }

    const elapsed = clampScalar((nowTimestampMs - this.animationStartMs) / TRANSITION_DURATION_MS, 0, 1);
    const eased = TICKER_EASING(elapsed);

    positionTickerRow(
      this.rowPrevious,
      lerpScalar(0, -ROW_HEIGHT_PX, eased),
      1,
      clampScalar(1 - elapsed * 1.35, 0, 1),
    );
    positionTickerRow(this.rowActive, lerpScalar(ROW_HEIGHT_PX, 0, eased), eased, 1);
    positionTickerRow(this.rowIncoming, lerpScalar(ROW_HEIGHT_PX * 2, ROW_HEIGHT_PX, eased), 0, eased);

    if (elapsed < 1) return;

    applyTickerRowText(this.rowPrevious, this.rowActive.textContent);
    applyTickerRowText(this.rowActive, this.rowIncoming.textContent);
    this.queuedSteps.shift();
    this.animationStartMs = null;
    this.resetPositions();
  }
}
