import { createElement } from 'react';
import { loadObservabilityYaml, resolveDebugFlag } from '../../shared/config/observabilityGate.js';
import type { CliExecutionResult, CliTerminalStreamEvent, ZavorthCliFlags } from './ZavorthCliContract.js';
import {
  buildTerminalShellCommandRegistry,
  buildTerminalShellSnapshot,
  createTerminalShellStreamRenderBuffer,
  createTerminalShellHistoryStore,
  formatTerminalShellSelectableCardLine,
  formatTerminalShellScreen,
  queueTerminalShellInput,
  reduceTerminalShellCardSelection,
  reduceTerminalShellFocus,
  reduceTerminalShellInput,
  resolveTerminalShellCardAction,
  type TerminalShellCard,
  type TerminalShellCardAction,
  type TerminalShellCardSelectionState,
  type TerminalShellFocusState,
  type TerminalShellInputState,
  type TerminalShellMessage,
  type TerminalShellQueuedItem,
} from './ZavorthCliTerminalShell.js';
import { normalizeTerminalComposerInput } from './ZavorthCliTerminalComposer.js';
import { renderEditorWithCursor } from './components/TerminalMultilineEditor.js';
import { formatTokenBadge, TerminalTokenMeter } from './components/TerminalTokenTelemetry.js';
import { createCommandPaletteComponent } from './palette/ZavorthCliCommandPaletteInk.js';
import { buildStatusLineSnapshot } from './status/ZavorthStatusLineService.js';
import { renderStatusLine } from './status/ZavorthStatusLineRenderer.js';
import { toggleZavorthAnimations } from './ZavorthSettingsService.js';
import { getZavorthSettings } from './ZavorthSettingsService.js';
import {
  buildWorkspaceTree,
  createProcessGitStatusReader,
  filterWorkspaceTreeByQuery,
  flattenWorkspaceTree,
  type WorkspaceTreeSnapshot,
} from './components/TerminalWorkspaceTree.js';
import { TerminalWorkspaceTreePanel } from './components/TerminalWorkspaceTreeComponent.js';
import { ZavorthEditorBridgeService } from '../../domain/surface/editor/ZavorthEditorBridgeService.js';
import { InterruptSteeringController } from '../../domain/channels/infrastructure/channel-core/InterruptSteeringController.js';
import { SessionEffortLadderService } from '../../domain/sessions/application/SessionEffortLadderService.js';
import { getCliVoiceComposerService } from './voice/ZavorthCliVoiceComposerService.js';
import { getLocalVoiceTTS } from '../../domain/channels/voice/LocalVoiceTTS.js';

import { logger } from '../../logger.js';
import { asErrorLike, errorMessage } from '../../utils/errorLike.js';
import { envString } from '@zavorth/config/runtimeEnv';
/** Session-scoped reasoning effort ladder; persists across shell re-renders in-process. */
const sessionEffortLadder = new SessionEffortLadderService();

type InkModule = typeof import('ink');
type ReactModule = typeof import('react');
type InkKey = import('ink').Key;

export type ZavorthTerminalShellRunnerParams = {
  flags: ZavorthCliFlags;
  runOnce: (rawInput: string, flags: ZavorthCliFlags) => Promise<CliExecutionResult>;
  initialText: string;
  welcomeText?: string | null;
  initialCards?: TerminalShellCard[];
  initialMessages?: TerminalShellMessage[];
  force?: boolean;
  steerActiveRun?: (input: {
    text: string;
    sessionId: string;
    userId: string;
    queueItemId: string;
  }) => Promise<{ ok: boolean; notice: string }>;
};

export type ZavorthTerminalShellRunResult = {
  rendered: boolean;
  exitCode: number;
};

export type TerminalShellCardDecisionInput = {
  action: TerminalShellCardAction;
  flags: ZavorthCliFlags;
  cards: TerminalShellCard[];
  selection: TerminalShellCardSelectionState;
  runOnce: (rawInput: string, flags: ZavorthCliFlags) => Promise<CliExecutionResult>;
};

export type TerminalShellCardDecisionResult = {
  ok: boolean;
  notice: string;
  command: string | null;
  message: TerminalShellMessage;
  card: TerminalShellCard;
};

const COLORS = {
  brand: '#00ffaa',
  muted: '#7c8a96',
  text: '#f4fbf8',
  dim: '#4f5f68',
  warning: '#fbbf24',
  danger: '#fb7185',
  panel: '#11382d',
};

function terminalShellCardColor(card: TerminalShellCard): string {
  switch (card.kind) {
    case 'approval':
      return COLORS.warning;
    case 'diff':
      return COLORS.danger;
    case 'result':
      return COLORS.brand;
    case 'tool':
      return '#38bdf8';
    default:
      return COLORS.panel;
  }
}

export async function runTerminalShellCardDecision(
  input: TerminalShellCardDecisionInput,
): Promise<TerminalShellCardDecisionResult> {
  const decision = resolveTerminalShellCardAction({
    action: input.action,
    cards: input.cards,
    selection: input.selection,
  });
  if (!decision.applied || !decision.command) {
    return {
      ok: false,
      notice: decision.notice,
      command: null,
      message: {
        role: 'system',
        text: decision.notice,
      },
      card: {
        kind: 'approval',
        title: 'Decision not sent',
        status: 'waiting',
        body: decision.notice,
      },
    };
  }
  const result = await input.runOnce(decision.command, {
    ...input.flags,
    repl: true,
  });
  const output = result.output.map((entry) => String(entry || '').trim()).filter(Boolean).join('\n\n')
    || (result.ok ? 'Decision recorded.' : result.error || 'Decision needs attention.');
  return {
    ok: result.ok,
    notice: result.ok ? 'Decision applied through the governed HUD.' : 'Decision did not apply; review the message above.',
    command: decision.command,
    message: {
      role: result.ok ? 'assistant' : 'system',
      text: output,
    },
    card: {
      kind: result.ok ? 'result' : 'approval',
      title: result.ok ? 'Decision recorded' : 'Decision blocked',
      status: result.ok ? input.action : 'waiting',
      body: output.split(/\r?\n/).slice(0, 2),
    },
  };
}

function shouldAttemptInk(force?: boolean): boolean {
  if (force) {
    return true;
  }
  if (envString('CI') || envString('ZAVORTH_DISABLE_INK') === '1') {
    return false;
  }
  return Boolean(
    process.stdin?.isTTY
    && process.stdout?.isTTY
    && typeof (process.stdin as unknown as Record<string, unknown>).setRawMode === 'function',
  );
}

export async function runZavorthCliTerminalShellInk(
  params: ZavorthTerminalShellRunnerParams,
): Promise<ZavorthTerminalShellRunResult> {
  if (!shouldAttemptInk(params.force)) {
    return { rendered: false, exitCode: 0 };
  }

  try {
    const [ink, react] = await Promise.all([import('ink'), import('react')]);
    const actionState = { exitCode: 0 };
    const instance = ink.render(
      createElement(TerminalShellInkApp, {
        ink,
        react,
        actionState,
        ...params,
      }),
      {
        exitOnCtrlC: false,
        patchConsole: false,
      },
    );
    await instance.waitUntilExit();
    return { rendered: true, exitCode: actionState.exitCode };
  } catch (error: unknown) {
    if (resolveDebugFlag({ yamlValue: loadObservabilityYaml().inkDebug ?? null, envValue: envString('ZAVORTH_TERMINAL_INK_DEBUG') ?? null, envVar: 'ZAVORTH_TERMINAL_INK_DEBUG', yamlKey: 'inkDebug' }).enabled) {
      console.error(asErrorLike(error).stack || errorMessage(error));
    }
    return { rendered: false, exitCode: 0 };
  }
}

function TerminalShellInkApp(props: ZavorthTerminalShellRunnerParams & {
  ink: InkModule;
  react: ReactModule;
  actionState: { exitCode: number };
}) {
  const { ink, react, flags, runOnce, welcomeText, actionState } = props;
  const { Box, Text, useApp, useInput, useStdin } = ink;
  const { useEffect, useMemo, useRef, useState } = react;
  const app = useApp();
  const stdin = useStdin();
  const canUseInput = Boolean((props.force || (process.stdin?.isTTY && process.stdout?.isTTY)) && stdin.isRawModeSupported);
  const historyStore = useMemo(() => createTerminalShellHistoryStore(), []);
  const [inputState, setInputState] = useState<TerminalShellInputState>(() => ({
    value: '',
    cursor: 0,
    paletteOpen: false,
    voiceArmed: false,
    history: historyStore.load(),
    historyIndex: null,
  }));
  const [busy, setBusy] = useState(false);
  const voiceComposer = useMemo(() => getCliVoiceComposerService(), []);
  const voiceTts = useMemo(() => getLocalVoiceTTS(), []);
  const [voiceRecording, setVoiceRecording] = useState(false);
  const [voiceWaveform, setVoiceWaveform] = useState('');
  const [ttsSpeaking, setTtsSpeaking] = useState(false);

  useEffect(() => {
    return voiceComposer.subscribe((state) => {
      setVoiceRecording(state.status === 'recording');
      setVoiceWaveform(state.waveform);
    });
  }, [voiceComposer]);
  const [focusState, setFocusState] = useState<TerminalShellFocusState>({
    mode: 'daily',
    sectionId: 'chat',
    target: 'composer',
  });
  const [messages, setMessages] = useState<TerminalShellMessage[]>(() => (
    props.initialMessages?.length
      ? [...props.initialMessages]
      : [
        {
          role: 'assistant',
          text: String(welcomeText || 'Ready for a new request.').split(/\r?\n/).slice(0, 4).join(' '),
        },
      ]
  ));
  const [cards, setCards] = useState<TerminalShellCard[]>(() => [...(props.initialCards || [])]);
  const [cardSelection, setCardSelection] = useState<TerminalShellCardSelectionState>({ selectedIndex: null });
  const [queue, setQueue] = useState<TerminalShellQueuedItem[]>([]);
  const [notice, setNotice] = useState('Enter sends. Shift+Enter adds a line. / opens commands.');
  const tokenMeter = useMemo(() => new TerminalTokenMeter(), []);
  const [, setTelemetryTick] = useState(0);
  const [treeOpen, setTreeOpen] = useState(false);
  const [treeSnapshot, setTreeSnapshot] = useState<WorkspaceTreeSnapshot | null>(null);
  const [treeLoading, setTreeLoading] = useState(false);
  const [treeIndex, setTreeIndex] = useState(0);
  const [treeQuery, setTreeQuery] = useState('');
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [animationsEnabled, setAnimationsEnabled] = useState(() => getZavorthSettings().animationsEnabled);
  const editorBridge = useMemo(() => new ZavorthEditorBridgeService(), []);
  const activeAbortRef = useRef<AbortController | null>(null);
  const interruptController = useMemo(() => new InterruptSteeringController(), []);
  const lastEscapeAtRef = useRef(0);
  const streamRenderBuffer = useMemo(() => createTerminalShellStreamRenderBuffer({
    intervalMs: 120,
    onFlush: (text) => {
      setMessages((current) => {
        const withoutLive = current.filter(
          (message) => message.role !== 'assistant' || !message.text.startsWith('[stream] '),
        );
        return [...withoutLive.slice(-6), { role: 'assistant', text: `[stream] ${text}` }];
      });
    },
  }), []);

  const shell = useMemo(() => buildTerminalShellSnapshot({
    mode: focusState.mode,
    sessionId: flags.sessionId,
    profileId: flags.userId || 'local-user',
    providerLabel: 'auto',
    modelLabel: 'auto',
    activeRun: busy,
    input: inputState.value,
    messages,
    cards,
    queue,
    voiceArmed: inputState.voiceArmed,
  }), [focusState.mode, flags.sessionId, flags.userId, busy, inputState.value, inputState.voiceArmed, messages, cards, queue]);

  const submit = async () => {
    const raw = inputState.value.trim();
    if (!raw || busy) {
      if (raw && busy) {
        // Live steering routes /steer <instruction> to the active run.
        const isSteerCommand = raw.toLowerCase().startsWith('/steer ');
        if (isSteerCommand) {
          const steerInstruction = raw.slice('/steer '.length).trim();
          const queueItemId = `queued-${queue.length + 1}`;
          let steerFailureNotice: string | null = null;
          if (props.steerActiveRun) {
            try {
              const result = await props.steerActiveRun({
                text: steerInstruction,
                sessionId: flags.sessionId,
                userId: flags.userId || 'local-user',
                queueItemId,
              });
              setNotice(result.notice);
              setInputState((state) => ({ ...state, value: '', cursor: 0, paletteOpen: false }));
              if (result.ok) {
                setCards((current) => [
                  ...current.slice(-4),
                  {
                    kind: 'status',
                    title: 'Live steering',
                    status: 'accepted',
                    body: steerInstruction,
                  },
                ]);
                return;
              }
              steerFailureNotice = result.notice;
            } catch (error: unknown) {
              logger.warn('[Zavorth Cli Terminal Shell Ink App] filesystem check failed', error);
    steerFailureNotice = `Live steering unavailable: ${errorMessage(error)}`;
  }
          }
          const queued = queueTerminalShellInput({
            activeRun: true,
            text: `/steer ${steerInstruction}`,
            existingQueue: queue,
          });
          setQueue(queued.queue);
          const queuedNotice = `Steering instruction queued: "${steerInstruction.slice(0, 40)}"`;
          setNotice(steerFailureNotice ? `${steerFailureNotice} ${queuedNotice}` : queuedNotice);
          setInputState((state) => ({ ...state, value: '', cursor: 0, paletteOpen: false }));
          return;
        }
        const queued = queueTerminalShellInput({
          activeRun: true,
          text: raw,
          existingQueue: queue,
        });
        setQueue(queued.queue);
        setNotice(queued.operatorNotice);
        setInputState((state) => ({ ...state, value: '', cursor: 0, paletteOpen: false }));
      }
      return;
    }
    if (/^(quit|exit)$/i.test(raw)) {
      actionState.exitCode = 0;
      app.exit();
      return;
    }

    const normalized = normalizeTerminalComposerInput(raw);
    historyStore.append(raw);
    const nextHistory = historyStore.load();
    setBusy(true);
    setInputState((state) => ({
      ...state,
      value: '',
      cursor: 0,
      paletteOpen: false,
      history: nextHistory,
      historyIndex: null,
    }));
    setMessages((current) => [...current.slice(-6), { role: 'user', text: raw }]);
    setCards((current) => [
      ...current.slice(-4),
      {
        kind: normalized.startsWith('/') ? 'tool' : 'status',
        title: normalized.startsWith('/') ? 'Command' : 'Working',
        status: 'running',
        body: normalized,
      },
    ]);

    try {
      const abortController = new AbortController();
      activeAbortRef.current = abortController;
      const startedAt = Date.now();
      const terminalStream = {
        onEvent: async (event: CliTerminalStreamEvent) => {
          if (abortController.signal.aborted) {
            streamRenderBuffer.abort();
            return;
          }
          if (event.type === 'tool') {
            setCards((current) => [
              ...current.slice(-4),
              {
                kind: 'tool',
                title: event.title || 'Tool activity',
                status: event.status || 'running',
                body: event.text || event.delta || '',
              },
            ]);
            return;
          }
          if (event.type === 'start') {
            streamRenderBuffer.abort();
            streamRenderBuffer.start();
            setNotice('Streaming response...');
            return;
          }
          if (event.type === 'delta') {
            streamRenderBuffer.push({
              delta: event.delta,
              accumulated: event.accumulated,
            });
            return;
          }
          if (event.type === 'done') {
            streamRenderBuffer.complete({
              accumulated: event.accumulated,
            });
            setNotice('Stream complete.');
            return;
          }
          if (event.type === 'status' || event.type === 'error') {
            setCards((current) => [
              ...current.slice(-4),
              {
                kind: event.type === 'error' ? 'approval' : 'status',
                title: event.title || 'Runtime',
                status: event.status || event.type,
                body: event.text || '',
              },
            ]);
          }
        },
      };
      const result = await runOnce(normalized, {
        ...flags,
        repl: true,
        terminalStream,
        terminalAbortSignal: abortController.signal,
      });
      if (abortController.signal.aborted) {
        return;
      }
      const output = result.output.map((entry) => String(entry || '').trim()).filter(Boolean).join('\n\n')
        || (result.ok ? 'Done.' : result.error || 'Needs attention.');
      tokenMeter.recordSample({ inputChars: raw.length, outputChars: output.length, latencyMs: Date.now() - startedAt });
      setTelemetryTick((tick) => tick + 1);
      setMessages((current) => [...current.slice(-6), {
        role: result.ok ? 'assistant' : 'system',
        text: output,
      }]);
      setCards((current) => [
        ...current.slice(-4),
        {
          kind: result.ok ? 'result' : 'approval',
          title: result.ok ? 'Result' : 'Needs attention',
          status: result.ok ? 'done' : 'waiting',
          body: output.split(/\r?\n/).slice(0, 2),
        },
      ]);
      setNotice(result.ok ? 'Ready.' : 'Review the message above before continuing.');
    } catch (error: unknown) {
      const message = errorMessage(error);
      setMessages((current) => [...current.slice(-6), { role: 'system', text: message }]);
      setCards((current) => [...current.slice(-4), {
        kind: 'approval',
        title: 'Error',
        status: 'stopped',
        body: message,
      }]);
      setNotice('The request stopped safely.');
    } finally {
      streamRenderBuffer.abort();
      activeAbortRef.current = null;
      setBusy(false);
    }
  };

  const runCardAction = async (action: TerminalShellCardAction) => {
    if (busy) {
      setNotice('Wait for the active request or interrupt it with Ctrl+C.');
      return;
    }
    const visibleCards = cards.slice(-4);
    const decision = resolveTerminalShellCardAction({
      action,
      cards: visibleCards,
      selection: cardSelection,
    });
    if (!decision.applied || !decision.command) {
      setNotice(decision.notice);
      setFocusState((state) => reduceTerminalShellFocus(state, { type: 'target', target: 'cards' }));
      return;
    }
    setBusy(true);
    setNotice(decision.notice);
    setCards((current) => [
      ...current.slice(-4),
      {
        kind: 'approval',
        title: `${action[0].toUpperCase()}${action.slice(1)} approval`,
        status: 'running',
        body: decision.command,
      },
    ]);
    try {
      const result = await runTerminalShellCardDecision({
        action,
        flags,
        cards: visibleCards,
        selection: cardSelection,
        runOnce,
      });
      setMessages((current) => [...current.slice(-6), result.message]);
      setCards((current) => [
        ...current.slice(-4),
        result.card,
      ]);
      setNotice(result.notice);
    } catch (error: unknown) {
      const message = errorMessage(error);
      setMessages((current) => [...current.slice(-6), { role: 'system', text: message }]);
      setCards((current) => [...current.slice(-4), {
        kind: 'approval',
        title: 'Decision error',
        status: 'stopped',
        body: message,
      }]);
      setNotice('The decision stopped safely.');
    } finally {
      setBusy(false);
    }
  };

  useInput((input: string, key: InkKey) => {
    if (!canUseInput) {
      return;
    }
    if (commandPaletteOpen) {
      if (key.escape) {
        setCommandPaletteOpen(false);
        setNotice('Command palette closed.');
      }
      return;
    }
    if (key.ctrl && input === 'c') {
      if (busy) {
        activeAbortRef.current?.abort();
        setBusy(false);
        setCards((current) => [...current.slice(-4), {
          kind: 'status',
          title: 'Interrupted',
          status: 'stopped',
          body: 'The active request was interrupted locally.',
        }]);
        setNotice('Interrupted safely. Ready for the next request.');
        return;
      }
      actionState.exitCode = 0;
      app.exit();
      return;
    }
    if (key.ctrl && input === 'm') {
      if (voiceRecording) {
        void (async () => {
          setNotice('Finalizing voice transcription...');
          const transcript = await voiceComposer.stopAndCommit();
          if (transcript) {
            setInputState((state) => reduceTerminalShellInput(state, { type: 'insertText', text: transcript }));
            setNotice(`Transcribed: "${transcript}"`);
          } else {
            setNotice('Voice dictation ended (no speech detected).');
          }
        })();
      } else {
        void voiceComposer.startRecording();
        setNotice('Voice dictation active. Speak now... (Ctrl+M commit, Esc stop)');
      }
      return;
    }
    if (voiceRecording && key.escape) {
      voiceComposer.cancel();
      setNotice('Voice dictation cancelled.');
      return;
    }
    if (key.ctrl && input === 'p') {
      if (voiceTts.isSpeaking()) {
        voiceTts.stop();
        setTtsSpeaking(false);
        setNotice('Audio read-aloud stopped.');
      } else {
        const lastAssistantMsg = [...shell.messages].reverse().find((m) => m.role === 'assistant' && !m.text.startsWith('[stream] '));
        if (lastAssistantMsg?.text) {
          setTtsSpeaking(true);
          setNotice('Playing read-aloud... (Ctrl+P to stop)');
          void voiceTts.speak(lastAssistantMsg.text).finally(() => {
            setTtsSpeaking(false);
          });
        } else {
          setNotice('No assistant message available to read aloud.');
        }
      }
      return;
    }
    if (key.ctrl && input === 'k') {
      if (commandPaletteOpen) {
        setCommandPaletteOpen(false);
        setNotice('Command palette closed.');
      } else {
        setCommandPaletteOpen(true);
        setNotice('Command palette. Type to search. Enter runs. Esc closes.');
      }
      return;
    }
    if (key.ctrl && input === 'a') {
      const next = toggleZavorthAnimations();
      setAnimationsEnabled(next);
      setNotice(`Animations ${next ? 'enabled' : 'disabled'}.`);
      return;
    }
    if (key.ctrl && input === 't') {
      if (treeOpen) {
        setTreeOpen(false);
        setTreeSnapshot(null);
        setNotice('Workspace tree closed.');
      } else {
        setTreeOpen(true);
        setTreeLoading(true);
        setTreeIndex(0);
        setTreeQuery('');
        try {
          const snapshot = buildWorkspaceTree(process.cwd(), { git: createProcessGitStatusReader() });
          setTreeSnapshot(snapshot);
          setNotice(`Workspace tree: ${snapshot.totalFiles} entries. Type to filter. Up/Down move. Enter inserts path. o editor command. Esc closes.`);
        } catch {
          setTreeSnapshot(null);
          setNotice('Workspace scan failed safely.');
        } finally {
          setTreeLoading(false);
        }
      }
      return;
    }
    const treeActive = treeOpen && focusState.target === 'composer';
    if (treeActive) {
      const flat = treeSnapshot
        ? filterWorkspaceTreeByQuery(flattenWorkspaceTree(treeSnapshot.nodes), treeQuery)
        : [];
      if (key.escape) {
        setTreeOpen(false);
        setTreeSnapshot(null);
        setTreeQuery('');
        setNotice('Workspace tree closed. Back to composer.');
        return;
      }
      if (key.backspace || key.delete) {
        setTreeQuery((query) => query.slice(0, Math.max(0, query.length - 1)));
        setTreeIndex(0);
        return;
      }
      if (input && !key.ctrl && !key.meta && !key.upArrow && !key.downArrow && !key.return && input.length === 1) {
        setTreeQuery((query) => query + input);
        setTreeIndex(0);
        return;
      }
      if (key.upArrow) {
        setTreeIndex((index) => Math.max(0, index - 1));
        return;
      }
      if (key.downArrow) {
        setTreeIndex((index) => Math.min(Math.max(0, flat.length - 1), index + 1));
        return;
      }
      if (key.return) {
        const selected = flat[treeIndex];
        if (selected && !selected.directory) {
          setInputState((state) => reduceTerminalShellInput(state, { type: 'insertText', text: selected.relativePath }));
          setTreeOpen(false);
          setTreeQuery('');
          setNotice(`Inserted ${selected.relativePath}.`);
        } else if (selected) {
          setNotice(`${selected.relativePath} is a directory.`);
        }
        return;
      }
      if (input === 'o') {
        const selected = flat[treeIndex];
        if (selected) {
          try {
            const launch = editorBridge.generateLaunchCommand(
              { absoluteFilePath: `${process.cwd()}/${selected.relativePath}`, lineNumber: 1 },
              'vscode',
            );
            setNotice(`Editor: ${launch.cliExecutable} ${launch.cliArgs.join(' ')}`);
          } catch {
            setNotice('Editor command unavailable.');
          }
        }
        return;
      }
    }
    if (key.tab) {
      const nextFocus = reduceTerminalShellFocus(focusState, { type: key.shift ? 'shiftTab' : 'tab' });
      setFocusState(nextFocus);
      if (nextFocus.target === 'cards') {
        setCardSelection((state) => reduceTerminalShellCardSelection(state, { type: 'next', cards: cards.slice(-4) }));
        setNotice('Card focus. Up/Down selects. a approve, r reject, d defer.');
      }
      return;
    }
    if (input === 'o' && !inputState.value) {
      setFocusState((state) => reduceTerminalShellFocus(state, { type: 'toggleMode' }));
      setNotice(focusState.mode === 'daily' ? 'Ops detail enabled.' : 'Daily mode enabled.');
      return;
    }
    const section = shell.sections.find((entry) => entry.shortcut === input);
    if (section && !inputState.value) {
      setFocusState((state) => reduceTerminalShellFocus(state, { type: 'section', sectionId: section.id }));
      return;
    }
    if (focusState.target === 'cards' && !inputState.value && ['a', 'r', 'd'].includes(input)) {
      const action = input === 'a' ? 'approve' : input === 'r' ? 'reject' : 'defer';
      void runCardAction(action);
      return;
    }
    if (key.return) {
      if (key.shift) {
        setInputState((state) => reduceTerminalShellInput(state, { type: 'key', key: 'shift+enter' }));
        return;
      }
      void submit();
      return;
    }
    if (key.escape) {
      if (focusState.target !== 'composer') {
        setFocusState((state) => reduceTerminalShellFocus(state, { type: 'escape' }));
        setCardSelection({ selectedIndex: null });
        setNotice('Back to composer.');
        return;
      }
      const escapeAt = Date.now();
      const isDoubleEscape = escapeAt - lastEscapeAtRef.current <= 500;
      lastEscapeAtRef.current = escapeAt;
      if (isDoubleEscape) {
        const decision = interruptController.requestInterrupt({
          surface: 'cli-tui',
          sessionId: flags.sessionId,
          isBusy: busy,
          hasDraft: inputState.value.trim().length > 0,
          draftText: inputState.value,
        });
        if (decision.interrupted) {
          activeAbortRef.current?.abort();
          setBusy(false);
          setCards((current) => [...current.slice(-4), {
            kind: 'status',
            title: 'Interrupted',
            status: 'stopped',
            body: 'Double-Esc interrupt: the active request was stopped safely.',
          }]);
          setNotice('Interrupted safely. Ready for the next request.');
        } else if (decision.reason === 'draft-present') {
          setNotice('Draft preserved. Clear or send the composer text before interrupting.');
        } else {
          setNotice('Nothing running.');
        }
        return;
      }
      setInputState((state) => reduceTerminalShellInput(state, { type: 'key', key: 'escape' }));
      return;
    }
    if (key.backspace || key.delete) {
      setInputState((state) => reduceTerminalShellInput(state, { type: 'key', key: key.delete && !key.backspace ? 'delete' : 'backspace' }));
      return;
    }
    if (key.leftArrow) {
      setInputState((state) => reduceTerminalShellInput(state, { type: 'key', key: key.ctrl ? 'ctrl+arrowleft' : 'arrowleft' }));
      return;
    }
    if (key.rightArrow) {
      setInputState((state) => reduceTerminalShellInput(state, { type: 'key', key: key.ctrl ? 'ctrl+arrowright' : 'arrowright' }));
      return;
    }
    if (key.ctrl && (key.upArrow || key.downArrow) && focusState.target === 'composer') {
      const step = sessionEffortLadder.step(flags.sessionId, key.upArrow ? 'up' : 'down');
      const clampNote = step.clampedByCapabilities
        ? `, clamped to ${step.clampedProviderEffort}`
        : '';
      setNotice(`Reasoning effort: ${step.requestedLevel} (provider: ${step.providerReasoningEffort}${clampNote}). Ctrl+Up/Ctrl+Down adjusts.`);
      return;
    }
    if (key.upArrow) {
      if (focusState.target === 'cards') {
        setCardSelection((state) => reduceTerminalShellCardSelection(state, { type: 'previous', cards: cards.slice(-4) }));
        setNotice('Card selected. a approve, r reject, d defer, Esc back.');
        return;
      }
      setInputState((state) => reduceTerminalShellInput(state, { type: 'key', key: 'arrowup' }));
      return;
    }
    if (key.downArrow) {
      if (focusState.target === 'cards') {
        setCardSelection((state) => reduceTerminalShellCardSelection(state, { type: 'next', cards: cards.slice(-4) }));
        setNotice('Card selected. a approve, r reject, d defer, Esc back.');
        return;
      }
      setInputState((state) => reduceTerminalShellInput(state, { type: 'key', key: 'arrowdown' }));
      return;
    }
    if (focusState.target === 'cards' && !inputState.value && (input === 'j' || input === 'k')) {
      setCardSelection((state) => reduceTerminalShellCardSelection(state, {
        type: input === 'k' ? 'previous' : 'next',
        cards: cards.slice(-4),
      }));
      setNotice('Card selected. a approve, r reject, d defer, Esc back.');
      return;
    }
    if (input === 'v' && !inputState.value) {
      setInputState((state) => reduceTerminalShellInput(state, { type: 'key', key: 'v' }));
      setNotice(inputState.voiceArmed ? 'Voice wake disarmed.' : 'Voice wake armed for this shell.');
      return;
    }
    if (input === '/') {
      setInputState((state) => reduceTerminalShellInput(state, { type: 'key', key: '/' }));
      return;
    }
    if (input) {
      setInputState((state) => reduceTerminalShellInput(state, { type: 'insertText', text: input }));
    }
  });

  const palette = inputState.paletteOpen
    ? buildTerminalShellCommandRegistry().commands
      .filter((command) => {
        const query = inputState.value.replace(/^\/+/, '').toLowerCase();
        return !query || command.command.toLowerCase().includes(query) || command.title.toLowerCase().includes(query);
      })
      .slice(0, 6)
    : [];
  const visibleCards = shell.cards.slice(-4);

  return createElement(Box, { flexDirection: 'column', paddingX: 1 }, [
    createElement(Box, { key: 'top', justifyContent: 'space-between' }, [
      createElement(Text, { key: 'brand', color: COLORS.brand, bold: true }, 'Zavorth Terminal Shell'),
      createElement(Text, { key: 'meta', color: COLORS.muted }, `${shell.mode} / ${shell.sessionId} / ${shell.profileId} / ${busy ? 'running' : 'ready'}`),
    ]),
    createElement(Text, { key: 'tabs', color: COLORS.muted }, shell.sections.map((section) => (
      section.id === focusState.sectionId ? `[${section.shortcut}:${section.title}]` : `${section.shortcut}:${section.title}`
    )).join('  ')),
    createElement(Box, { key: 'conversation', flexDirection: 'column', borderStyle: 'round', borderColor: COLORS.panel, paddingX: 1, marginTop: 1 }, [
      createElement(Box, { key: 'conversation-header', justifyContent: 'space-between' }, [
        createElement(Text, { key: 'label', color: focusState.target === 'timeline' ? COLORS.brand : COLORS.muted }, 'Conversation'),
        createElement(Text, { key: 'tts-badge', color: ttsSpeaking ? '#22c55e' : COLORS.dim }, ttsSpeaking ? '[🔊 Speaking... Ctrl+P: stop]' : '[🔊 Ctrl+P: read aloud]'),
      ]),
      ...shell.messages.slice(-5).map((message, index) => createElement(Text, {
        key: `message-${index}`,
        color: message.role === 'user' ? COLORS.brand : message.role === 'system' ? COLORS.warning : COLORS.text,
      }, `${message.role}: ${message.text}${message.role === 'assistant' ? '  🔊' : ''}`)),
    ]),
    createElement(Box, { key: 'cards', flexDirection: 'column', marginTop: 1 }, [
      createElement(Text, { key: 'cards-label', color: focusState.target === 'cards' ? COLORS.brand : COLORS.muted }, shell.mode === 'ops' ? 'Inline cards' : 'Activity'),
      ...(visibleCards.length ? visibleCards.map((card, index) => {
        const selected = focusState.target === 'cards' && cardSelection.selectedIndex === index;
        const color = selected ? COLORS.brand : terminalShellCardColor(card);
        return createElement(Box, {
          key: `card-${index}`,
          borderStyle: selected ? 'round' : 'single',
          borderColor: color,
          paddingX: 1,
          marginTop: index === 0 ? 0 : 1,
        }, [
          createElement(Text, {
            key: 'line',
            color,
            bold: selected,
          }, formatTerminalShellSelectableCardLine({
            card,
            mode: shell.mode,
            selected,
          })),
        ]);
      }) : [
        createElement(Text, { key: 'no-cards', color: COLORS.dim }, 'none'),
      ]),
      ...(focusState.target === 'cards' && visibleCards.length ? [
        createElement(Text, { key: 'card-keys', color: COLORS.dim }, 'Up/Down or j/k move. a approve  r reject  d defer  Esc composer'),
      ] : []),
    ]),
    ...(palette.length ? [
      createElement(Box, { key: 'palette', flexDirection: 'column', borderStyle: 'round', borderColor: COLORS.panel, paddingX: 1, marginTop: 1 }, [
        createElement(Text, { key: 'palette-label', color: focusState.target === 'palette' ? COLORS.brand : COLORS.muted }, 'Commands'),
        ...palette.map((command) => createElement(Text, { key: command.id, color: COLORS.text }, `${command.command}  ${command.title}`)),
      ]),
    ] : []),
    ...(shell.composer.queue.length ? [
      createElement(Box, { key: 'queue', flexDirection: 'column', marginTop: 1 }, [
        createElement(Text, { key: 'queue-label', color: focusState.target === 'queue' ? COLORS.brand : COLORS.muted }, 'Queue'),
        ...shell.composer.queue.slice(-4).map((item) => createElement(Text, { key: item.id, color: COLORS.warning }, `${item.status} ${item.kind}: ${item.text}`)),
      ]),
    ] : []),
    createElement(Box, { key: 'composer', flexDirection: 'column', borderStyle: 'round', borderColor: focusState.target === 'composer' ? COLORS.brand : COLORS.panel, paddingX: 1, marginTop: 1 }, [
      ...(voiceRecording ? [
        createElement(Box, { key: 'voice-active', flexDirection: 'row', alignItems: 'center' }, [
          createElement(Text, { key: 'rec-badge', color: COLORS.danger, bold: true }, '[● REC] '),
          createElement(Text, { key: 'waveform' }, voiceWaveform),
          createElement(Text, { key: 'rec-help', color: '#22c55e' }, ' Listening... (Ctrl+M to commit, Esc to cancel)'),
        ]),
      ] : []),
      createElement(Text, { key: 'input', color: inputState.value ? COLORS.text : COLORS.muted }, `> ${renderEditorWithCursor(inputState.value, inputState.cursor, shell.composer.placeholder)}`),
      createElement(Text, { key: 'hint', color: COLORS.muted }, `${notice} ${shell.composer.voiceArmed ? 'voice: armed' : 'voice: off'} [Ctrl+M: dictation] history:${inputState.history?.length || 0}`),
    ]),
    ...(treeOpen ? [
      createElement(TerminalWorkspaceTreePanel, {
        key: 'tree',
        ink,
        snapshot: treeSnapshot,
        selectedIndex: treeIndex,
        focused: focusState.target === 'composer',
        loading: treeLoading,
        filterQuery: treeQuery,
        filterFn: filterWorkspaceTreeByQuery,
      }),
    ] : []),
    ...(commandPaletteOpen ? [
      createElement(CommandPaletteOverlay, {
        key: 'command-palette',
        ink,
        react,
        onSelect: (entry) => {
          setCommandPaletteOpen(false);
          setNotice(`Palette: running ${entry.command}`);
          setInputState((state) => reduceTerminalShellInput(state, { type: 'insertText', text: entry.command }));
        },
        onClose: () => {
          setCommandPaletteOpen(false);
          setNotice('Command palette closed.');
        },
      }),
    ] : []),
    createElement(Text, { key: 'telemetry', color: COLORS.dim }, `tokens ${formatTokenBadge(tokenMeter.snapshot())}${animationsEnabled ? '' : ' (animations off)'}`),
    createElement(Text, {
      key: 'status-line',
      color: COLORS.muted,
    }, renderStatusLine(buildStatusLineSnapshot({
      providerLabel: 'auto',
      modelLabel: 'auto',
      mode: shell.mode,
      workspace: process.cwd(),
      sessionId: flags.sessionId,
      activeRun: busy,
      // eslint-disable-next-line no-control-regex
    })).replace(/\u001b\[[0-9;]*m/g, '')),
    createElement(Text, { key: 'footer', color: COLORS.dim }, canUseInput ? 'Tab focus. 1-7 sections. Ctrl+K palette. Ctrl+M dictation. Ctrl+P read aloud. Ctrl+A animations. Ctrl+T tree. Enter send. Ctrl+C interrupt/exit.' : props.initialText || formatTerminalShellScreen(shell)),
  ]);
}

function CommandPaletteOverlay(props: {
  ink: InkModule;
  react: ReactModule;
  onSelect: (entry: import('./palette/ZavorthPaletteEntry.js').ZavorthPaletteEntry) => void;
  onClose: () => void;
}) {
  const { useMemo } = props.react;
  const Palette = useMemo(() => createCommandPaletteComponent(props.ink, props.react), [props.ink, props.react]);
  return createElement(Palette, { ink: props.ink, onSelect: props.onSelect, onClose: props.onClose });
}
