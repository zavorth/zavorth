import { ZAVORTH_ORB_SKINS, type OrbSkin } from '../../../../../../../packages/mascot-engine/src/index';
import type { AgentExecutionTask } from '../../domain/AgentExecutionTask';
import {
  CONTEXT_TOOL_CATEGORIES,
  normalizeContextTarget,
  resolveContextColor,
  type ContextColorBinding,
} from '../../domain/context-color';
import { resolveSentinelGlowColor } from '../../domain/DockGeometry';
import type { LiveDiffSample, PlanUsageSnapshot } from '../../domain/DockStateStore';
import {
  resolveIslandHotkeyBridge,
  type IslandHotkeyActionState,
  type IslandHotkeysState,
} from '../../domain/hotkey-bridge-port';
import {
  formatAcceleratorChips,
  parseAcceleratorFromKeyboardEvent,
} from '../../domain/hotkey-parser';
import {
  buildSessionPillCatalog,
  resolvePillColor,
  type PillSpec,
} from '../../domain/pill-catalog';
import type { DockViewType } from '../../domain/types';
import {
  generateSkinFromColor,
  parseColorLiteral,
  rgbToHex,
} from '../../domain/skin-generator';
import {
  clearChildren,
  createElement,
  createIndicatorDot,
  createSvgIcon,
} from '../components/ElementBuilder';
import { DOCK_ICON_PATHS } from '../components/DockIcons';
import {
  createMiniSentinelAvatar,
  pruneDisconnectedSentinels,
} from '../components/SubagentSentinelGrid';
import {
  renderAgnosticEntityCard,
  type AgnosticCardActionHooks,
} from './AgnosticEntityCard';
import { DockTextTicker } from './DockTextTicker';
import { renderDiffSnippetLines } from './DiffLines';
import { buildLiveDiffBadge } from './LiveDiffBadge';
import {
  buildDockPromptView,
  type DockPromptViewHost,
} from './DockPromptView';
import {
  buildDockChooseActionView,
  buildDockDropZoneView,
  buildDockIngestingView,
  type DockChooseActionViewHost,
  type DockDropZoneViewHost,
  type DockIngestingViewHost,
} from './DockDropZoneView';
import { rendererLogger } from '../../../../core/logging/rendererLogger.js';

export interface DockViewActionDelegates {
  switchView(targetView: DockViewType): void;
  collapseDock(): void;
  focusTaskId(taskId: string): void;
  openPrimaryTerminal(): void;
  openTargetWorkspace(): void;
  openExternalUrl(url: string): void;
  decideHitlApproval(decision: 'allow' | 'deny'): void;
  /** Grants the capabilities the dictation is waiting for. */
  grantVoiceConsent(): void;
  toggleAudioEnabled(): void;
  setAudioVolume(volume: number): void;
  setAutoCollapseSeconds(seconds: number): void;
  applySkinDeck(skin: OrbSkin): void;
  /** Creates/updates a telemetry binding (category or driver) via the cascade. */
  setContextBindingColor(target: string, color: string): void;
  /** Removes a telemetry binding (driver override or category customization). */
  removeContextBinding(target: string): void;
  /** Applies (or resets, accelerator=null) a global hotkey via the bridge. */
  setIslandHotkey(action: string, accelerator: string | null): Promise<unknown> | unknown;
  openSettingsWindow(): void;
  playFeedbackChime(): void;
  submitPrompt(query: string, fileContext?: string): Promise<void> | void;
  markMailRead?(id: string): void;
}

export interface DockViewHost {
  element: HTMLElement;
  sync(): void;
  focus?(): void;
  updateAnimation?(nowMs: number): void;
}

export interface DockPresenterStateSource {
  activeView: DockViewType;
  focusedTask: AgentExecutionTask | null;
  secondaryTasks: readonly AgentExecutionTask[];
  isSoundActive: boolean;
  audioGain: number;
  autoCollapseSeconds: number;
  skinDeck: OrbSkin;
  isDragOver: boolean;
  uploadedFileName?: string;
  uploadProgressFraction: number;
  pendingApprovalCommand?: string;
  pendingApprovalDiffSnippet?: string;
  systemNotificationMessage?: string;
  /** The level of the voice being heard, 0..1; null when nothing is heard. */
  voiceLevel?: number | null;
  /** The capabilities the operator still has to grant for the dictation. */
  voiceConsentScopes?: readonly string[];
  chatMessages: readonly { id: number; role: 'user' | 'assistant'; content: string }[];
  isAgentThinking: boolean;
  liveDiff: LiveDiffSample | null;
  planUsage: PlanUsageSnapshot | null;
  /** Operator context-telemetry bindings (driver overrides + category customs). */
  contextBindings: readonly ContextColorBinding[];
  /** Active capability signal, when a tool currently holds the wheel. */
  activeContext?: { toolId: string; label: string; color: string } | null;
  mailItems?: readonly { id: string; from: string; subject: string; preview: string; receivedAt: string; read?: boolean }[];
  searchQuery?: string;
  resultDetail?: string;
}

function createStyledCardContainer(
  washColor?: string,
  ...children: (Node | string)[]
): HTMLElement {
  const container = createElement('div', { class: washColor ? 'z-dock-card z-dock-card--wash' : 'z-dock-card' }, ...children);
  if (washColor) {
    container.style.setProperty('--z-card-wash', washColor);
  }
  return container;
}

function createActionButton(
  label: string,
  variant: 'primary' | 'secondary',
  clickHandler: () => void,
  shortcutKey?: string,
  testId?: string,
): HTMLElement {
  return createElement(
    'button',
    {
      class: `z-dock-btn z-dock-btn--${variant}`,
      onclick: clickHandler,
      ...(testId ? { 'data-testid': testId } : {}),
    },
    createElement('span', { text: label }),
    shortcutKey ? createElement('span', { class: 'z-dock-kbd', text: shortcutKey }) : null,
  );
}

export function buildDockHeader(
  actions: DockViewActionDelegates,
  state: () => DockPresenterStateSource,
): DockViewHost {
  const tabHome = createElement(
    'button',
    { class: 'z-dock-tab', title: 'Session Overview', onclick: () => navigate('overview') },
    createSvgIcon(DOCK_ICON_PATHS.home, 13),
  );
  const tabChat = createElement(
    'button',
    { class: 'z-dock-tab', title: 'Ask Zavorth', onclick: () => navigate('prompt') },
    createSvgIcon(DOCK_ICON_PATHS.chatBubble, 13),
  );
  const tabDrop = createElement(
    'button',
    { class: 'z-dock-tab', title: 'Ingest Workspace File', onclick: () => navigate('upload') },
    createSvgIcon(DOCK_ICON_PATHS.plus, 13),
  );

  const gearButton = createElement(
    'button',
    { class: 'z-dock-header-btn', title: 'Dock Settings', onclick: () => navigate('settings') },
    createSvgIcon(DOCK_ICON_PATHS.gear, 14),
  );
  const audioButton = createElement(
    'button',
    { class: 'z-dock-header-btn', title: 'Audio Feedback', onclick: () => actions.toggleAudioEnabled() },
    createSvgIcon(DOCK_ICON_PATHS.audioActive, 14),
  );

  function navigate(view: DockViewType): void {
    actions.playFeedbackChime();
    actions.switchView(view);
  }

  const headerRoot = createElement(
    'div',
    { class: 'z-dock-header' },
    createElement('div', { class: 'z-dock-tabs' }, tabHome, tabChat, tabDrop),
    createElement('div', { class: 'z-dock-header-actions' }, gearButton, audioButton),
  );

  return {
    element: headerRoot,
    sync(): void {
      const current = state().activeView;
      tabHome.classList.toggle('is-active', current === 'overview' || current === 'empty');
      tabChat.classList.toggle('is-active', current === 'prompt');
      tabDrop.classList.toggle('is-active', current === 'upload');
      gearButton.classList.toggle('is-active', current === 'settings');

      clearChildren(gearButton);
      gearButton.append(
        createSvgIcon(current === 'settings' ? DOCK_ICON_PATHS.gearFill : DOCK_ICON_PATHS.gear, 14),
      );

      clearChildren(audioButton);
      audioButton.append(
        createSvgIcon(state().isSoundActive ? DOCK_ICON_PATHS.audioActive : DOCK_ICON_PATHS.audioMuted, 14),
      );

      headerRoot.style.opacity = current === 'confused' ? '0' : '1';
    },
  };
}

const PILL_RENDER_CEILING = 8;

const PILL_KIND_FALLBACK_ICONS = {
  tool: DOCK_ICON_PATHS.gear,
  agent: DOCK_ICON_PATHS.stack,
  subagent: DOCK_ICON_PATHS.ellipsis,
} as const;

export function buildOverviewView(
  actions: DockViewActionDelegates,
  state: () => DockPresenterStateSource,
): DockViewHost {
  const textTicker = new DockTextTicker();
  const liveDiffBadge = buildLiveDiffBadge();
  const titleContainer = createElement('div', { class: 'z-dock-who' });
  const tickerBody = createElement('div', { class: 'z-dock-card-body' }, titleContainer, textTicker.element);
  const leftBody = createElement('div', { class: 'z-dock-overview-left-body' });

  const planUsageChip = createElement(
    'button',
    {
      class: 'z-dock-plan-chip',
      title: 'Plan usage',
      style: 'display:none;',
    },
    createSvgIcon(DOCK_ICON_PATHS.timer, 10),
  );
  planUsageChip.addEventListener('click', () => actions.switchView('plan'));

  const jumpButton = createElement(
    'button',
    {
      class: 'z-dock-icon-btn z-dock-jump',
      title: 'Reveal Workspace',
      onclick: () => actions.openTargetWorkspace(),
    },
    createSvgIcon(DOCK_ICON_PATHS.arrowUpRight, 8),
  );

  const leftCard = createStyledCardContainer(undefined, leftBody, jumpButton);
  const subagentPillsSlot = createElement('div', { class: 'z-dock-pills' });
  const rightCard = createStyledCardContainer(undefined, subagentPillsSlot);

  const rootElement = createElement(
    'div',
    { class: 'z-dock-view z-dock-view--overview' },
    createElement('div', { class: 'z-dock-overview-left' }, leftCard),
    createElement('div', { class: 'z-dock-overview-right' }, rightCard),
  );

  let isDetailDrilldownOpen = false;
  let activeFocusTaskId: string | null = null;
  let cachedPillsKey = '';

  const cardHooks: AgnosticCardActionHooks = {
    get isDetailOpen() {
      return isDetailDrilldownOpen;
    },
    openDetailView() {
      isDetailDrilldownOpen = true;
      actions.playFeedbackChime();
    },
    closeDetailView() {
      isDetailDrilldownOpen = false;
      actions.playFeedbackChime();
    },
    openSettingsView: () => actions.openSettingsWindow(),
  };

  return {
    element: rootElement,
    updateAnimation(nowMs: number): void {
      textTicker.updateFrame(nowMs);
      liveDiffBadge.updateSampleWindow(nowMs);
    },
    sync(): void {
      const current = state();
      const task = current.focusedTask;

      if (task?.id !== activeFocusTaskId) {
        activeFocusTaskId = task?.id ?? null;
        isDetailDrilldownOpen = false;
      }

      const isMainSession = !task || task.id === 'session_main';

      if (isMainSession) {
        clearChildren(leftBody);
        leftBody.append(tickerBody);

        clearChildren(titleContainer);
        titleContainer.append(
          createIndicatorDot(task?.color ?? '#10B981', 7),
          createElement('span', { class: 'z-dock-entity-title', text: 'Zavorth' }),
        );
        if (task && task.steps.length > 1) {
          titleContainer.append(
            createElement('span', {
              class: 'z-dock-step-count',
              text: `${task.steps.length}`,
            }),
          );
        }
        titleContainer.append(liveDiffBadge.element, planUsageChip);
        textTicker.syncTaskSteps(task);
      } else if (task) {
        clearChildren(leftBody);
        leftBody.append(renderAgnosticEntityCard(task, cardHooks));
      }

      jumpButton.style.display = isDetailDrilldownOpen ? 'none' : '';

      liveDiffBadge.syncSample(current.liveDiff);
      planUsageChip.style.display = current.planUsage ? '' : 'none';
      planUsageChip.classList.toggle('is-saturated', current.planUsage?.saturated ?? false);

      const catalogTasks = task ? [task, ...current.secondaryTasks] : [...current.secondaryTasks];
      const catalog = buildSessionPillCatalog(catalogTasks, task?.id ?? 'session_main');
      const pillsKey = `${catalog.map((spec) => spec.id).join('|')}|deck:${current.skinDeck.name}`;
      if (pillsKey !== cachedPillsKey) {
        cachedPillsKey = pillsKey;
        const taskLookup = new Map(catalogTasks.map((catalogTask) => [catalogTask.id, catalogTask]));
        clearChildren(subagentPillsSlot);
        for (const spec of catalog.slice(0, PILL_RENDER_CEILING)) {
          subagentPillsSlot.append(
            renderCatalogPill(spec, taskLookup, actions, current.skinDeck),
          );
        }
        pruneDisconnectedSentinels();
      }
    },
  };
}

function renderCatalogPill(
  spec: PillSpec,
  taskLookup: ReadonlyMap<string, AgentExecutionTask>,
  actions: DockViewActionDelegates,
  skinDeck: OrbSkin,
): HTMLElement {
  const accent = resolvePillColor(spec, skinDeck);
  const linkedTask =
    spec.action?.type === 'focus-task' ? taskLookup.get(spec.action.taskId) ?? null : null;

  const identityNode = linkedTask
    ? createMiniSentinelAvatar(linkedTask, 24)
    : createElement(
        'span',
        { class: 'z-dock-pill-icon' },
        createSvgIcon(spec.icon ?? PILL_KIND_FALLBACK_ICONS[spec.kind], 11),
      );

  const pill = createElement(
    'div',
    {
      class: `z-dock-pill z-dock-pill--${spec.kind}`,
      onclick: () => {
        if (spec.action?.type === 'focus-task') {
          actions.focusTaskId(spec.action.taskId);
        }
      },
    },
    identityNode,
    createElement('span', { class: 'z-dock-pill-label', text: spec.label }),
  );

  pill.style.borderColor = `${accent}24`;
  pill.addEventListener('mouseenter', () => {
    pill.style.background = `${accent}2e`;
    pill.style.borderColor = `${accent}8c`;
    pill.style.boxShadow = `0 2px 10px ${accent}59`;
  });
  pill.addEventListener('mouseleave', () => {
    pill.style.background = '';
    pill.style.borderColor = `${accent}24`;
    pill.style.boxShadow = '';
  });

  return pill;
}

export function buildEmptyStandbyView(
  actions: DockViewActionDelegates,
): DockViewHost {
  const body = createElement(
    'div',
    {
      class: 'z-dock-card-stack',
      style: 'padding:0 18px 0 118px;flex-direction:row;align-items:center;gap:16px;',
    },
    createElement(
      'div',
      { style: 'display:flex;flex-direction:column;gap:5px;' },
      createElement('div', { class: 'z-dock-card-title', text: 'All subagents in standby.' }),
      createElement('div', {
        class: 'z-dock-card-sub',
        text: 'Drop workspace files or query the ensemble.',
      }),
    ),
    createElement('div', { style: 'flex:1 1 auto;' }),
    createActionButton('Ask Zavorth', 'primary', () => actions.switchView('prompt')),
  );

  return {
    element: createElement('div', { class: 'z-dock-view' }, createStyledCardContainer(undefined, body)),
    sync(): void {},
  };
}

export function buildHitlApprovalView(
  actions: DockViewActionDelegates,
  state: () => DockPresenterStateSource,
): DockViewHost {
  const titleBox = createElement('div');
  const codeBox = createElement('div', { class: 'z-dock-code' });
  const diffSnippetBox = createElement('pre', { class: 'z-dock-diff', style: 'display:none;' });
  const actionsRow = createElement('div', { class: 'z-dock-card-actions' });
  const viewRoot = createElement(
    'div',
    { class: 'z-dock-view' },
    createStyledCardContainer(
      'rgba(245, 165, 36, 0.45)',
      createElement(
        'div',
        { class: 'z-dock-card-stack', style: 'padding:4px 16px 4px 116px;' },
        titleBox,
        codeBox,
        diffSnippetBox,
        actionsRow,
      ),
    ),
  );

  actionsRow.append(
    createActionButton('Deny', 'secondary', () => actions.decideHitlApproval('deny'), 'N', 'island-action-deny'),
    createActionButton('Approve Action', 'primary', () => actions.decideHitlApproval('allow'), 'Y', 'island-action-approve'),
  );

  let renderedDiffSnippet: string | null = null;

  return {
    element: viewRoot,
    sync(): void {
      const s = state();
      clearChildren(titleBox);
      titleBox.append(
        createElement(
          'div',
          { class: 'z-dock-who' },
          createIndicatorDot(s.focusedTask?.color ?? '#F5A524', 8),
          createElement('span', { class: 'z-dock-entity-title', text: s.focusedTask?.name ?? 'Zavorth' }),
          createElement('span', { text: 'requires human approval' }),
        ),
      );
      codeBox.textContent = s.pendingApprovalCommand || 'Awaiting command approval...';

      const snippet = s.pendingApprovalDiffSnippet || null;
      if (snippet !== renderedDiffSnippet) {
        renderedDiffSnippet = snippet;
        if (snippet) {
          renderDiffSnippetLines(diffSnippetBox, snippet);
        } else {
          clearChildren(diffSnippetBox);
        }
        diffSnippetBox.style.display = snippet ? '' : 'none';
      }
    },
  };
}

export function buildQuestionPromptView(
  actions: DockViewActionDelegates,
  state: () => DockPresenterStateSource,
): DockViewHost {
  const titleBox = createElement('div');
  const promptTextBox = createElement('div', { class: 'z-dock-card-title' });
  const replyInput = document.createElement('input');
  replyInput.type = 'text';
  replyInput.placeholder = 'Type your answer...';
  replyInput.className = 'z-dock-input';
  replyInput.style.flex = '1';
  replyInput.style.minWidth = '0';

  const sendBtn = createActionButton('Send', 'primary', () => {
    const val = replyInput.value.trim();
    if (!val) return;
    void actions.submitPrompt(val);
    replyInput.value = '';
  });

  const continueBtn = createActionButton('Continue', 'secondary', () => {
    void actions.submitPrompt('Continue');
  });

  replyInput.addEventListener('keydown', (event: KeyboardEvent) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      sendBtn.click();
    }
  });

  const interactiveRow = createElement(
    'div',
    { class: 'z-dock-actions', style: 'display:flex;gap:6px;align-items:center;margin-top:4px;' },
    replyInput,
    sendBtn,
    continueBtn,
  );

  const viewRoot = createElement(
    'div',
    { class: 'z-dock-view' },
    createStyledCardContainer(
      'rgba(34, 211, 238, 0.45)',
      createElement('div', { class: 'z-dock-card-stack', style: 'padding:4px 16px 4px 116px;' }, titleBox, promptTextBox, interactiveRow),
    ),
  );

  return {
    element: viewRoot,
    sync(): void {
      const s = state();
      clearChildren(titleBox);
      titleBox.append(
        createElement(
          'div',
          { class: 'z-dock-who' },
          createIndicatorDot(s.focusedTask?.color ?? '#22D3EE', 8),
          createElement('span', { class: 'z-dock-entity-title', text: s.focusedTask?.name ?? 'Zavorth' }),
          createElement('span', { text: 'is requesting clarification' }),
        ),
      );
      promptTextBox.textContent = s.focusedTask?.steps.at(-1) ?? 'Agent needs clarification.';
    },
  };
}

export function buildErrorNotificationView(
  actions: DockViewActionDelegates,
  state: () => DockPresenterStateSource,
): DockViewHost {
  const titleBox = createElement('div');
  const errorTitle = createElement('div', { class: 'z-dock-card-title', text: 'Execution stopped on error.' });
  const detailBox = createElement('div', { class: 'z-dock-card-sub' });
  const actionsRow = createElement(
    'div',
    { class: 'z-dock-card-actions' },
    createActionButton('Retry', 'primary', () => actions.switchView('overview')),
    createActionButton('Open App', 'secondary', () => actions.openTargetWorkspace()),
  );

  const viewRoot = createElement(
    'div',
    { class: 'z-dock-view' },
    createStyledCardContainer(
      'rgba(244, 80, 94, 0.45)',
      createElement('div', { class: 'z-dock-card-stack', style: 'padding:4px 16px 4px 116px;' }, titleBox, errorTitle, detailBox, actionsRow),
    ),
  );

  return {
    element: viewRoot,
    sync(): void {
      const s = state();
      clearChildren(titleBox);
      titleBox.append(
        createElement(
          'div',
          { class: 'z-dock-who' },
          createIndicatorDot('#F4505E', 8),
          createElement('span', { class: 'z-dock-entity-title', text: s.focusedTask?.name ?? 'Zavorth' }),
          createElement('span', { text: 'Task failed' }),
        ),
      );
      detailBox.textContent = s.focusedTask?.steps.at(-1) ?? 'No exception details available.';
    },
  };
}

export function buildFinishedNotificationView(
  actions: DockViewActionDelegates,
  state: () => DockPresenterStateSource,
): DockViewHost {
  const titleBox = createElement('div');
  const headline = createElement('div', { class: 'z-dock-card-title' });
  const actionsRow = createElement(
    'div',
    { class: 'z-dock-card-actions' },
    createActionButton('Open Session', 'primary', () => actions.openPrimaryTerminal()),
    createActionButton('OK', 'secondary', () => actions.collapseDock()),
  );

  const viewRoot = createElement(
    'div',
    { class: 'z-dock-view' },
    createStyledCardContainer(
      'rgba(16, 185, 129, 0.45)',
      createElement('div', { class: 'z-dock-card-stack', style: 'padding:4px 16px 4px 116px;' }, titleBox, headline, actionsRow),
    ),
  );

  return {
    element: viewRoot,
    sync(): void {
      const s = state();
      clearChildren(titleBox);
      titleBox.append(
        createElement(
          'div',
          { class: 'z-dock-who' },
          createIndicatorDot('#10B981', 8),
          createElement('span', { class: 'z-dock-entity-title', text: s.focusedTask?.name ?? 'Zavorth' }),
          createElement('span', { text: 'Finished cleanly' }),
        ),
      );
      headline.textContent = s.focusedTask?.steps.at(-1) ?? 'Task finished successfully.';
    },
  };
}

export function buildSystemNoteView(
  actions: DockViewActionDelegates,
  state: () => DockPresenterStateSource,
): DockViewHost {
  const messageBox = createElement('div', { class: 'z-dock-card-title' });
  // The waveform is a bar, not a sentence: it carries the level of the
  // voice and nothing else, so it needs no translation and no copy.
  const levelTrack = createElement('div', {
    class: 'z-dock-voice-level',
    style:
      'display:flex;align-items:center;gap:2px;height:10px;margin-top:6px;opacity:0;transition:opacity 120ms ease;',
  });
  const levelBars = Array.from({ length: 5 }, () =>
    createElement('i', {
      style:
        'display:inline-block;width:3px;height:4px;border-radius:1px;background:currentColor;opacity:0.35;',
    }),
  );
  for (const bar of levelBars) {
    levelTrack.appendChild(bar);
  }
  // The permission the dictation is waiting for is the one thing the island
  // asks the operator to do, so it is the one thing that gets a button.
  const consentRow = createElement('div', {
    class: 'z-dock-card-actions',
    style: 'display:none;margin-top:8px;',
  });
  consentRow.append(
    createActionButton('Allow', 'primary', () => actions.grantVoiceConsent(), 'Y'),
  );
  const viewRoot = createElement(
    'div',
    { class: 'z-dock-view' },
    createStyledCardContainer(
      undefined,
      createElement(
        'div',
        { class: 'z-dock-card-stack', style: 'padding:0 18px 0 98px;' },
        messageBox,
        levelTrack,
        consentRow,
      ),
    ),
  );

  return {
    element: viewRoot,
    sync(): void {
      messageBox.textContent = state().systemNotificationMessage ?? '';

      const pendingScopes = state().voiceConsentScopes ?? [];
      consentRow.style.display = pendingScopes.length > 0 ? '' : 'none';

      const level = state().voiceLevel ?? null;
      levelTrack.style.opacity = level === null ? '0' : '1';
      if (level === null) {
        for (const bar of levelBars) {
          bar.style.opacity = '0.35';
          bar.style.height = '4px';
        }
        return;
      }

      const clamped = Math.max(0, Math.min(1, level));
      const litBars = Math.round(clamped * levelBars.length);
      levelBars.forEach((bar, index) => {
        bar.style.opacity = index < litBars ? '1' : '0.35';
        bar.style.height = `${4 + Math.round(clamped * 6)}px`;
      });
    },
  };
}

const PLAN_SATURATED_WASH = 'rgba(245, 165, 36, 0.45)';
const PLAN_SATURATED_GLOW = resolveSentinelGlowColor('ratelimit');

/** Compact token counts for the uncapped state: 945, 1.2k, 3.4M. */
function formatTokenCount(count: number): string {
  if (count < 1_000) return String(count);
  if (count < 1_000_000) {
    const kilos = count / 1_000;
    const text = Number.isInteger(kilos) ? `${kilos}` : kilos.toFixed(1);
    return `${text}k`;
  }
  const millions = count / 1_000_000;
  const text = Number.isInteger(millions) ? `${millions}` : millions.toFixed(1);
  return `${text}M`;
}

/** Treats non-finite or negative token figures as absent — never NaN math. */
function isPresentTokenCount(value: number | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function isPresentTokenCeiling(value: number | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

export function buildPlanUsageView(state: () => DockPresenterStateSource): DockViewHost {
  const saturationDot = createElement('i', { class: 'z-dock-plan-dot' });
  const windowLabel = createElement('span', { class: 'z-dock-plan-window' });
  const headButton = createElement(
    'button',
    { class: 'z-dock-plan-head', title: 'Plan usage — click to expand' },
    createSvgIcon(DOCK_ICON_PATHS.timer, 12),
    createElement('span', { class: 'z-dock-plan-title', text: 'Plan Usage' }),
    saturationDot,
    windowLabel,
  );

  const windowFill = createElement('div', { class: 'z-dock-plan-fill' });
  const windowTrack = createElement('div', { class: 'z-dock-plan-track' }, windowFill);
  const windowStats = createElement('div', { class: 'z-dock-plan-stat' });
  const honestNote = createElement('div', { class: 'z-dock-card-sub' });
  const bodyStack = createElement(
    'div',
    { class: 'z-dock-plan-body', style: 'display:none;' },
    windowTrack,
    windowStats,
    honestNote,
  );

  const card = createStyledCardContainer(
    undefined,
    createElement(
      'div',
      { class: 'z-dock-card-stack', style: 'padding:12px 18px 12px 108px;' },
      headButton,
      bodyStack,
    ),
  );
  const viewRoot = createElement('div', { class: 'z-dock-view' }, card);

  let isExpanded = false;
  headButton.addEventListener('click', () => {
    isExpanded = !isExpanded;
    bodyStack.style.display = isExpanded ? '' : 'none';
  });

  return {
    element: viewRoot,
    sync(): void {
      const usage = state().planUsage;
      card.style.display = usage ? '' : 'none';
      if (!usage) return;

      const isSaturated = usage.saturated;
      card.classList.toggle('z-dock-card--wash', isSaturated);
      if (isSaturated) {
        card.style.setProperty('--z-card-wash', PLAN_SATURATED_WASH);
      }
      saturationDot.classList.toggle('is-saturated', isSaturated);
      saturationDot.style.background = isSaturated ? PLAN_SATURATED_GLOW : '';

      const used = isPresentTokenCount(usage.tokensUsed) ? usage.tokensUsed : null;
      const ceiling = isPresentTokenCeiling(usage.tokensLimit) ? usage.tokensLimit : null;

      if (used !== null && ceiling !== null) {
        windowLabel.textContent =
          usage.windowLabel ?? (isSaturated ? 'Rate limit active' : 'Current window');
        windowTrack.style.display = '';
        windowFill.style.width = `${Math.min(100, Math.round((used / ceiling) * 100))}%`;
        windowStats.textContent = `${used} / ${ceiling} tokens`;
        honestNote.textContent =
          'Live window counts reported by the agent payload; weekly rollup lands when the bridge carries it.';
        return;
      }

      windowTrack.style.display = 'none';

      if (used !== null) {
        windowLabel.textContent = usage.windowLabel ?? 'Pay-as-you-go';
        windowStats.textContent = `${formatTokenCount(used)} tokens · Pay-as-you-go`;
        honestNote.textContent =
          'Session usage from the agent payload; no provider quota window is published.';
        return;
      }

      windowLabel.textContent =
        usage.windowLabel ?? (isSaturated ? 'Rate limit active' : 'Current window');
      windowStats.textContent = isSaturated
        ? 'Rate limit reported saturated.'
        : 'No token counts in the current payload yet.';
      honestNote.textContent =
        'Saturation flag reported by the agent payload; token counts land when the bridge carries them.';
    },
  };
}

export function buildDockSettingsView(
  actions: DockViewActionDelegates,
  state: () => DockPresenterStateSource,
): DockViewHost {
  const soundSwitch = createElement('button', {
    class: 'z-dock-switch',
    onclick: () => actions.toggleAudioEnabled(),
  });
  const volumeSlider = createElement('input', {
    type: 'range',
    min: '0',
    max: '0.2',
    step: '0.005',
    oninput: (e: Event) => actions.setAudioVolume(Number((e.target as HTMLInputElement).value)),
  }) as HTMLInputElement;

  const autoCloseLabel = createElement('span');
  const delayButtons = [10, 15, 30].map((seconds) =>
    createElement('button', {
      class: 'z-dock-seg-btn',
      onclick: () => actions.setAutoCollapseSeconds(seconds),
      text: `${seconds}s`,
    }),
  );

  // ── Rest Color / Base — the only at-rest skin control (no cosmetic names) ──
  let selectedPresetKey: string | null = null;
  const presetEntries = Object.entries(ZAVORTH_ORB_SKINS);

  const baseColorInput = createElement('input', {
    type: 'color',
    class: 'z-dock-skin-color',
    value: '#10B981',
  }) as HTMLInputElement;

  const swatchButtons = presetEntries.map(([presetKey, preset]) =>
    createElement('button', {
      class: 'z-dock-skin-swatch',
      title: preset.name,
      style: `background: linear-gradient(135deg, ${preset.base[3]} 0%, ${preset.glow} 100%);`,
      onclick: () => {
        selectedPresetKey = presetKey;
        baseColorInput.value = preset.glow;
        markSelectedSwatch();
      },
    }),
  );
  const swatchRow = createElement('div', { class: 'z-dock-skin-swatches' }, ...swatchButtons);

  function markSelectedSwatch(): void {
    swatchButtons.forEach((button, index) => {
      button.classList.toggle('is-active', presetEntries[index][0] === selectedPresetKey);
    });
  }

  baseColorInput.addEventListener('input', () => {
    selectedPresetKey = null;
    markSelectedSwatch();
  });

  const applyBaseButton = createElement('button', {
    class: 'z-dock-btn z-dock-btn--primary z-dock-skin-apply',
    text: 'Apply',
    onclick: () => {
      const presetSkin = selectedPresetKey !== null ? ZAVORTH_ORB_SKINS[selectedPresetKey] : null;
      actions.applySkinDeck(presetSkin ?? generateSkinFromColor(baseColorInput.value));
    },
  });

  // ── Tool Telemetry — context color bindings (cascata) ─────────────────────
  const telemetryList = createElement('div', { class: 'z-dock-ctx-list' });
  let renderedTelemetryKey = '';

  function buildTelemetryRow(config: {
    target: string;
    label: string;
    color: string;
    stateTag: string;
    removable: boolean;
  }): HTMLElement {
    const swatch = createElement('span', { class: 'z-dock-ctx-swatch' });
    swatch.style.background = config.color;

    const colorInput = createElement('input', {
      type: 'color',
      class: 'z-dock-skin-color',
      value: config.color,
    }) as HTMLInputElement;
    colorInput.addEventListener('input', () => {
      swatch.style.background = colorInput.value;
    });
    colorInput.addEventListener('change', () => {
      actions.setContextBindingColor(config.target, colorInput.value);
    });

    const row = createElement(
      'div',
      { class: 'z-dock-ctx-row' },
      swatch,
      createElement('span', { class: 'z-dock-ctx-label', text: config.label }),
      createElement('span', { class: 'z-dock-ctx-state', text: config.stateTag }),
      createElement('span', { style: 'flex:1 1 auto;' }),
      colorInput,
    );

    if (config.removable) {
      row.append(
        createElement('button', {
          class: 'z-dock-ctx-remove',
          title: 'Remove override',
          text: '\u2715',
          onclick: () => actions.removeContextBinding(config.target),
        }),
      );
    }
    return row;
  }

  function syncTelemetryRows(): void {
    const snapshot = state();
    const bindings = snapshot.contextBindings;
    const baseGlow = snapshot.skinDeck.glow;
    const key = `${JSON.stringify(bindings)}|${baseGlow}`;
    if (key === renderedTelemetryKey) return;
    renderedTelemetryKey = key;

    clearChildren(telemetryList);
    for (const descriptor of CONTEXT_TOOL_CATEGORIES) {
      const customBinding = bindings.find(
        (binding) =>
          binding.isCategory && normalizeContextTarget(binding.targetId) === descriptor.category,
      );
      const resolution = resolveContextColor(
        bindings,
        descriptor.category,
        descriptor.category,
        baseGlow,
      );
      telemetryList.append(
        buildTelemetryRow({
          target: descriptor.category,
          label: customBinding?.label ?? descriptor.label,
          color: resolution.color,
          stateTag: customBinding ? 'Custom' : 'Default',
          removable: Boolean(customBinding),
        }),
      );
    }
    for (const binding of bindings.filter((entry) => !entry.isCategory)) {
      const parsed = parseColorLiteral(binding.baseColor);
      telemetryList.append(
        buildTelemetryRow({
          target: binding.targetId,
          label: binding.label,
          color: parsed ? rgbToHex(parsed) : baseGlow,
          stateTag: 'Override',
          removable: true,
        }),
      );
    }
  }

  // ── Global Hotkeys — island-wide shortcuts via the desktop bridge ─────────
  const hotkeyBridge = resolveIslandHotkeyBridge();
  const hotkeyList = createElement('div', { class: 'z-dock-ctx-list z-dock-hotkey-list' });
  let hotkeyRenderKey = '';
  let hotkeysState: IslandHotkeysState | null = null;
  let hotkeysUnavailable = hotkeyBridge === null;
  let hotkeysLoadStarted = false;

  function renderHotkeyRows(): void {
    if (!hotkeyBridge || hotkeysUnavailable) {
      if (hotkeyRenderKey === 'unavailable') return;
      hotkeyRenderKey = 'unavailable';
      clearChildren(hotkeyList);
      hotkeyList.append(
        createElement('div', {
          class: 'z-dock-card-sub',
          text: 'Hotkey settings unavailable in this build.',
        }),
      );
      return;
    }

    if (!hotkeysState) return;

    const renderKey = JSON.stringify(hotkeysState.actions);
    if (renderKey === hotkeyRenderKey) return;
    hotkeyRenderKey = renderKey;
    clearChildren(hotkeyList);
    for (const actionState of hotkeysState.actions) {
      hotkeyList.append(buildHotkeyRow(actionState));
    }
  }

  function ensureHotkeysLoaded(): void {
    if (!hotkeyBridge || hotkeysLoadStarted) return;
    hotkeysLoadStarted = true;
    hotkeyBridge
      .getHotkeys()
      .then((snapshot) => {
        hotkeysState = snapshot;
        renderHotkeyRows();
      })
      .catch(() => {
        hotkeysUnavailable = true;
        renderHotkeyRows();
      });
  }

  async function commitHotkey(action: string, accelerator: string | null): Promise<void> {
    try {
      await Promise.resolve(actions.setIslandHotkey(action, accelerator));
    } catch (error) { rendererLogger.debug('The authoritative refetch below is the verdict either way.', error); }
    if (!hotkeyBridge) return;
    try {
      hotkeysState = await hotkeyBridge.getHotkeys();
    } catch (error) { rendererLogger.debug('Keep the last known truth when the refetch fails.', error); }
    renderHotkeyRows();
  }

  function buildHotkeyRow(actionState: IslandHotkeyActionState): HTMLElement {
    const isTaken = actionState.taken.length > 0;
    const stateTag = isTaken ? 'Taken' : actionState.override !== null ? 'Custom' : 'Default';
    const stateTagEl = createElement('span', {
      class: `z-dock-ctx-state${isTaken ? ' is-taken' : ''}`,
      text: stateTag,
    });
    if (isTaken) {
      stateTagEl.title = `Registered by another app: ${actionState.taken.join(', ')}`;
    }

    const chipsRow = createElement('span', { class: 'z-dock-hotkey-chips' });
    for (const combo of actionState.effective) {
      for (const chip of formatAcceleratorChips(combo)) {
        chipsRow.append(createElement('span', { class: 'z-dock-kbd', text: chip }));
      }
    }

    const captureButton = createElement('button', {
      class: 'z-dock-btn z-dock-btn--secondary z-dock-hotkey-capture',
      text: 'Capture',
      title: 'Record a new combination for this action',
    });

    const row = createElement(
      'div',
      { class: 'z-dock-ctx-row z-dock-hotkey-row' },
      createElement('span', { class: 'z-dock-ctx-label', text: actionState.label }),
      stateTagEl,
      chipsRow,
      createElement('span', { style: 'flex:1 1 auto;' }),
      captureButton,
    );

    if (actionState.override !== null) {
      row.append(
        createElement('button', {
          class: 'z-dock-ctx-remove',
          title: 'Reset to defaults',
          text: '\u2715',
          onclick: () => void commitHotkey(actionState.action, null),
        }),
      );
    }

    wireHotkeyCapture(captureButton, row, actionState.action);
    return row;
  }

  function wireHotkeyCapture(button: HTMLElement, row: HTMLElement, action: string): void {
    const endCapture = (): void => {
      row.classList.remove('is-capturing');
      button.removeEventListener('keydown', handleCaptureKeydown);
      button.removeEventListener('blur', handleCaptureBlur);
    };
    const handleCaptureBlur = (): void => endCapture();
    const handleCaptureKeydown = (event: KeyboardEvent): void => {
      event.preventDefault();
      event.stopPropagation();
      const parsed = parseAcceleratorFromKeyboardEvent(event);
      if (parsed.status === 'escape_reserved') {
        endCapture();
        return;
      }
      if (parsed.status !== 'ok') return; // modifier_only / invalid_key: keep listening
      endCapture();
      void commitHotkey(action, parsed.accelerator);
    };

    button.addEventListener('click', () => {
      if (row.classList.contains('is-capturing')) return;
      row.classList.add('is-capturing');
      button.addEventListener('keydown', handleCaptureKeydown);
      button.addEventListener('blur', handleCaptureBlur);
      button.focus();
    });
  }

  renderHotkeyRows();

  const rows = createElement(
    'div',
    { class: 'z-dock-settings-rows' },
    createElement('div', { class: 'z-dock-settings-row' }, soundSwitch, createElement('span', { text: 'Audio Sensory Cues' }), volumeSlider),
    createElement(
      'div',
      { class: 'z-dock-settings-row' },
      createElement(
        'div',
        { style: 'display:inline-flex;align-items:center;gap:6px;' },
        createSvgIcon(DOCK_ICON_PATHS.timer, 12),
        autoCloseLabel,
      ),
      createElement('div', { class: 'z-dock-seg-group' }, ...delayButtons),
    ),
    createElement(
      'div',
      { class: 'z-dock-settings-row', style: 'gap:14px;' },
      createElement(
        'span',
        { class: 'z-dock-badge' },
        createIndicatorDot('#10B981', 6),
        createElement('span', { text: 'Aegis Sentinel' }),
      ),
      createElement('div', { style: 'flex:1 1 auto;' }),
      createElement('button', {
        class: 'z-dock-link-btn',
        text: 'Open Zavorth Workspace…',
        onclick: () => actions.openTargetWorkspace(),
      }),
    ),
    createElement('div', { class: 'z-dock-settings-subhead', text: 'Rest Color / Base' }),
    createElement(
      'div',
      { class: 'z-dock-settings-row', style: 'gap:8px;' },
      swatchRow,
      baseColorInput,
      applyBaseButton,
    ),
    createElement('div', { class: 'z-dock-settings-subhead', text: 'Tool Telemetry' }),
    telemetryList,
    createElement('div', { class: 'z-dock-settings-subhead', text: 'Global Hotkeys' }),
    hotkeyList,
  );

  const viewRoot = createElement(
    'div',
    { class: 'z-dock-view' },
    createStyledCardContainer(
      undefined,
      createElement('div', { class: 'z-dock-card-stack', style: 'padding:14px 18px 14px 108px;' }, rows),
    ),
  );

  return {
    element: viewRoot,
    sync(): void {
      const s = state();
      soundSwitch.classList.toggle('is-on', s.isSoundActive);
      volumeSlider.value = String(s.audioGain);
      volumeSlider.style.opacity = s.isSoundActive ? '1' : '0.4';
      autoCloseLabel.textContent = `Auto-close · ${Math.round(s.autoCollapseSeconds)}s`;
      delayButtons.forEach((btn, index) => {
        btn.classList.toggle('is-active', s.autoCollapseSeconds === [10, 15, 30][index]);
      });

      const deck = s.skinDeck;
      const deckRgb = parseColorLiteral(deck.glow);
      if (deckRgb && document.activeElement !== baseColorInput) {
        baseColorInput.value = rgbToHex(deckRgb);
      }
      selectedPresetKey = presetEntries.find(([, preset]) => preset.name === deck.name)?.[0] ?? null;
      markSelectedSwatch();

      syncTelemetryRows();
      ensureHotkeysLoaded();
    },
  };
}

export function buildCompleteViewRegistry(
  actions: DockViewActionDelegates,
  state: () => DockPresenterStateSource,
  onChatHeightChange: () => void,
): Map<DockViewType, DockViewHost> {
  const map = new Map<DockViewType, DockViewHost>();

  map.set('overview', buildOverviewView(actions, state));
  map.set('empty', buildEmptyStandbyView(actions));
  map.set('approval', buildHitlApprovalView(actions, state));
  map.set('question', buildQuestionPromptView(actions, state));
  map.set('error', buildErrorNotificationView(actions, state));
  map.set('finished', buildFinishedNotificationView(actions, state));
  map.set('note', buildSystemNoteView(actions, state));
  map.set('settings', buildDockSettingsView(actions, state));
  map.set('plan', buildPlanUsageView(state));

  const promptHost = buildDockPromptView({
    onHeightChanged: onChatHeightChange,
    onSubmitPrompt: (q, f) => actions.submitPrompt(q, f),
  });
  map.set('prompt', {
    element: promptHost.element,
    sync(): void {
      const s = state();
      promptHost.sync(s.chatMessages, s.isAgentThinking, s.uploadedFileName);
    },
    focus: () => promptHost.focus(),
  });

  const dropZoneHost = buildDockDropZoneView();
  map.set('upload', {
    element: dropZoneHost.element,
    sync(): void {
      dropZoneHost.sync(state().isDragOver);
    },
  });

  const ingestingHost = buildDockIngestingView();
  map.set('uploading', {
    element: ingestingHost.element,
    sync(): void {
      const s = state();
      ingestingHost.sync(s.uploadedFileName ?? 'file', s.uploadProgressFraction);
    },
  });

  const chooseHost = buildDockChooseActionView(
    () => actions.switchView('prompt'),
    () => actions.switchView('overview'),
  );
  map.set('choose', {
    element: chooseHost.element,
    sync(): void {
      chooseHost.sync(state().uploadedFileName ?? 'file');
    },
  });

  const confusedRoot = createElement(
    'div',
    { class: 'z-dock-view' },
    createStyledCardContainer(
      'rgba(167, 139, 250, 0.35)',
      createElement(
        'div',
        { class: 'z-dock-card-stack', style: 'padding:8px 16px 8px 116px;' },
        createElement('div', { class: 'z-dock-card-title', text: 'Action interrupted' }),
        createElement('div', { class: 'z-dock-card-sub', text: 'Return to overview when ready.' }),
        createElement(
          'div',
          { class: 'z-dock-card-actions' },
          createActionButton('Back', 'secondary', () => actions.switchView('overview')),
        ),
      ),
    ),
  );
  map.set('confused', { element: confusedRoot, sync(): void {} });

  const mailList = createElement('div', { class: 'z-dock-card-stack', style: 'padding:6px 16px 6px 116px;' });
  const mailRoot = createElement('div', { class: 'z-dock-view' }, createStyledCardContainer(undefined, mailList));
  map.set('mail', {
    element: mailRoot,
    sync(): void {
      clearChildren(mailList);
      const items = state().mailItems ?? [];
      if (items.length === 0) {
        mailList.append(createElement('div', { class: 'z-dock-card-sub', text: 'Inbox synced. No unread messages.' }));
        return;
      }
      for (const item of items.slice(0, 2)) {
        const row = createElement(
          'div',
          { class: 'z-dock-ctx-row' },
          createElement('span', { class: 'z-dock-entity-title', text: `${item.from}: ${item.subject}` }),
          item.read
            ? createElement('span', { class: 'z-dock-card-sub', text: 'Read' })
            : createActionButton('Mark Read', 'secondary', () => actions.markMailRead?.(item.id)),
        );
        mailList.append(row);
      }
    },
  });

  const searchDetail = createElement('div', { class: 'z-dock-card-sub' });
  const searchingRoot = createElement(
    'div',
    { class: 'z-dock-view' },
    createStyledCardContainer(
      'rgba(99, 102, 241, 0.4)',
      createElement(
        'div',
        { class: 'z-dock-card-stack', style: 'padding:8px 16px 8px 116px;' },
        createElement('div', { class: 'z-dock-card-title', text: 'Searching context' }),
        searchDetail,
      ),
    ),
  );
  map.set('searching', {
    element: searchingRoot,
    sync(): void {
      searchDetail.textContent = state().searchQuery || 'Querying workspace index...';
    },
  });

  const resultBox = createElement('div', { class: 'z-dock-card-sub' });
  const resultRoot = createElement(
    'div',
    { class: 'z-dock-view' },
    createStyledCardContainer(
      'rgba(16, 185, 129, 0.35)',
      createElement(
        'div',
        { class: 'z-dock-card-stack', style: 'padding:8px 16px 8px 116px;' },
        createElement('div', { class: 'z-dock-card-title', text: 'Result ready' }),
        resultBox,
        createElement(
          'div',
          { class: 'z-dock-card-actions' },
          createActionButton('OK', 'primary', () => actions.switchView('overview')),
        ),
      ),
    ),
  );
  map.set('result', {
    element: resultRoot,
    sync(): void {
      resultBox.textContent = state().resultDetail || state().systemNotificationMessage || 'Done.';
    },
  });

  const greetingRoot = createElement(
    'div',
    { class: 'z-dock-view' },
    createStyledCardContainer(
      undefined,
      createElement(
        'div',
        { class: 'z-dock-card-stack', style: 'padding:12px 18px 12px 116px;' },
        createElement('div', { class: 'z-dock-card-title', text: 'Zavorth Ready' }),
        createElement('div', { class: 'z-dock-card-sub', text: 'Dynamic Island standing by.' }),
      ),
    ),
  );
  map.set('greeting', { element: greetingRoot, sync(): void {} });

  for (const [viewKey, host] of map.entries()) {
    host.element.setAttribute('data-testid', `island-view-${viewKey}`);
  }

  return map;
}
