import type { AgentExecutionTask } from '../../domain/AgentExecutionTask';
import {
  clearChildren,
  createElement,
  createIndicatorDot,
  createSvgIcon,
} from '../components/ElementBuilder';
import { DOCK_ICON_PATHS } from '../components/DockIcons';

export interface AgnosticCardActionHooks {
  isDetailOpen: boolean;
  openDetailView(): void;
  closeDetailView(): void;
  openSettingsView(): void;
}

export function renderAgnosticOverviewCard(
  task: AgentExecutionTask,
  onOpenDetail: () => void,
): HTMLElement {
  const isRunning = task.isActive();
  const accentColor = task.color;

  const header = createElement(
    'div',
    { class: 'z-card-head' },
    createIndicatorDot(accentColor, 6),
    createElement('b', { text: task.name }),
    task.role ? createElement('span', { class: 'z-card-role', text: task.role }) : null,
  );

  if (isRunning) {
    header.append(createElement('span', { class: 'z-card-pulse', style: `background:${accentColor};` }));
  }

  const stepRows = createElement('div', { class: 'z-card-rows' });
  const stepsToShow = task.steps.length > 0 ? task.steps.slice(-2) : [];

  if (stepsToShow.length === 0) {
    stepRows.append(
      createElement(
        'div',
        { class: 'z-card-status' },
        createElement('span', {
          text: task.statusText || (isRunning ? 'Processing...' : 'Idle / Ready'),
        }),
      ),
    );
  } else {
    for (const step of stepsToShow) {
      stepRows.append(
        createElement(
          'div',
          { class: 'z-card-row' },
          createIndicatorDot(isRunning ? accentColor : '#6B7280', 4),
          createElement('span', { class: 'z-card-step-text', text: step }),
        ),
      );
    }
  }

  const actions = createElement(
    'div',
    { class: 'z-card-actions' },
    createElement(
      'button',
      {
        class: 'z-card-detail-btn',
        title: 'View execution logs',
        onclick: onOpenDetail,
      },
      createSvgIcon(DOCK_ICON_PATHS.ellipsis, 8),
    ),
  );

  return createElement('div', { class: 'z-card' }, header, stepRows, actions);
}

export function renderAgnosticDetailCard(
  task: AgentExecutionTask,
  onBack: () => void,
): HTMLElement {
  const isRunning = task.isActive();
  const isFinished = task.state === 'finished';
  const isError = task.state === 'error';

  const badgeColor = isError ? '#F4505E' : isFinished ? '#10B981' : task.color;
  const statusLabel = isError ? 'Failed' : isFinished ? 'Completed' : isRunning ? 'Running' : 'Idle';

  const header = createElement(
    'div',
    { class: 'z-card-detail-head' },
    createElement(
      'button',
      {
        class: 'z-card-back-btn',
        title: 'Back to overview',
        onclick: onBack,
      },
      createSvgIcon(DOCK_ICON_PATHS.chevronLeft, 10, { strokeWidth: 2.4 }),
    ),
    createIndicatorDot(badgeColor, 6),
    createElement('b', { text: task.name }),
    createElement('span', {
      class: 'z-card-badge',
      style: `color:${badgeColor};background:${badgeColor}22;`,
      text: statusLabel,
    }),
  );

  const terminalBody = createElement('div', { class: 'z-card-detail-body' });
  const terminalLogs = task.details || task.steps.join('\n');

  if (terminalLogs.trim().length > 0) {
    terminalBody.append(
      createElement('pre', {
        class: 'z-card-detail-terminal',
        text: terminalLogs,
      }),
    );
  } else {
    terminalBody.append(
      createElement('div', {
        class: 'z-card-status',
        text: 'No log output emitted for this task.',
      }),
    );
  }

  return createElement('div', { class: 'z-card z-card--detail' }, header, terminalBody);
}

export function renderAgnosticEntityCard(
  task: AgentExecutionTask,
  hooks: AgnosticCardActionHooks,
): HTMLElement {
  return hooks.isDetailOpen
    ? renderAgnosticDetailCard(task, hooks.closeDetailView)
    : renderAgnosticOverviewCard(task, hooks.openDetailView);
}

export { clearChildren };
