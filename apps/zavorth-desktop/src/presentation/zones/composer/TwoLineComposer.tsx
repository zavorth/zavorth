import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { useStore } from '@nanostores/react';
import {
  IconPlus,
  IconArrowUp,
  IconChevronDown,
  IconWaveSine,
  IconCrosshair,
  IconMessageCircle,
  IconPencil,
  IconTrash,
  IconX,
  IconFolder,
  IconFolderPlus,
  IconCheck,
  IconArrowBackUp,
  IconBolt,
  IconFileText,
  IconLockCheck,
  IconCpu,
  IconGitBranch,
  IconTerminal2,
  IconWorld,
  IconUpload,
} from '@tabler/icons-react';
import {
  buildSmartPasteAttachment,
  shouldConvertPasteToAttachment,
} from '../../../core/composer/smartPasteAttachment';
import { registerComposerFileAttachmentConsumer } from '../../../core/composer/ComposerFileAttachments';
import { desktopBridge } from '../../../core/bridge/DesktopBridge';
import type { NativePickedFile } from '../../../core/contracts/IpcContracts.js';
import {
  $composerAttachmentInjection,
  $composerQuotes,
  clearComposerQuotes,
  focusComposerQuote,
  formatComposerQuotesForPrompt,
  removeComposerQuote,
  setActiveEditingQuoteId,
} from '../../../core/workspace/surfaceNavigationStore';
import {
  getActiveSession,
  selectedModelStore,
  effortLevelStore,
  permissionModeStore,
  pickedElementStore,
  activeWorkspaceStore,
  projectsStore,
  attachPickedElement,
  updateSelectedModel,
  updateEffortLevel,
  updatePermissionMode,
  updateActiveWorkspace,
  promptOpenProjectFolder,
  initRuntimeSync,
  isStreamingStore,
  deliverPromptToBot,
  cancelActiveStream,
  botsStore,
  sessionsStore,
  botSessionsStore,
  activeSessionIdStore,
  appendMessageToSession,
  createNewSession,
  branchSession,
  renameSession,
  splitSessionIdStore,
  setSplitSession,
  findSessionById,
} from '../../../core/session/SessionBus';
import { getWorkspaceGatewayPort } from '../../../core/gateway/IWorkspaceGatewayPort';
import { resolveConversationBackend } from '../../../core/session/sessionOwnerStamp';
import { openSettings } from '../../../core/settings/SettingsBus';
import {
  $pendingPinAttachments,
  consumePendingPinAttachments,
  formatPinSummary,
} from '../../../core/workspace/previewOverlayStore';
import { queueAnnotatePins } from '../../../core/workspace/annotateEvidence';
import { ConversationAllowancesBanner } from './ConversationAllowancesBanner';
import { CameraCaptureModal } from './CameraCaptureModal';
import { VoiceFanMenu } from './VoiceFanMenu';
import { shouldInterceptTypedVoiceStop } from '@/core/voice/voiceCommands';
import { grantConversationAllowance } from '../../../core/approval/ConversationAllowancesStore';
import {
  buildContextMentionCandidates,
  buildMentionContextPreamble,
  filterMentionCandidates,
  findMentionQuery,
  resolveMentions,
  type MentionCandidate,
  type MentionQuery,
} from '../../../core/session/mentions';
import { $desktopWidgets } from '../../../core/prism/widgetsStore';
import { toggleZenFocusMode } from '../../../core/workspace/workspaceLayoutStorage';
import {
  $responseTonePreset,
  buildResponseToneDirective,
} from '../../../core/personalization/responseToneStore';
import { buildRoundtablePrompt } from '../../../core/session/roundtablePrompt';
import {
  activeGroupIdStore,
  activeGroupMembersStore,
  approvalsStore,
  chatMessagesStore,
  chatSessionIdStore,
  chatStreamingStore,
  resolveGatewayApproval,
} from '../../../core/gateway/GatewayStores';
import { extractClipboardFiles, sanitizeComposerInput } from './composerPasteUtils';
import { isImeComposing } from '../../../app/quick-entry/ime';
import { shouldTypeToFocus } from '../../../core/composer/composerFocusKeys';
import {
  isSelectedConversationTarget,
  sendConversationMessage,
} from '../../../core/conversation/DesktopConversationService';
import { toConversationAttachments } from '../../../core/conversation/ConversationService';
import {
  createDirectConversationTarget,
  createRoomConversationTarget,
  selectedConversationStore,
} from '../../../core/conversation/ConversationStore';
import {
  formatSessionAsMarkdown,
  slugifyFilename,
  triggerFileDownload,
  type ExportableMessage,
} from '../../../core/session/sessionExportFormatter';
import type { WorkspaceMessage } from '../../../core/session/types';
import {
  activeServerRequestStore,
  serverRequestsStore,
  resolveApprovalServerRequest,
  resolveClarifyServerRequest,
  resolveValueServerRequest,
  rejectServerRequest,
} from '../../../core/gateway/serverRequestsStore';
import {
  $activeReasoningTelemetry,
  $currentContextProjections,
  $sessionCumulativeSummary,
  $sessionTokenomicsHistory,
  resolveModelPricingRates,
} from '../../../core/tokens/tokenomicsStore';
import { detectSessionContextDrift } from '../../../core/tokens/contextDrift';
import {
  useComposerQueueUndo,
  isUndoShortcut,
  isRedoShortcut,
} from '../../../core/composer/useComposerQueueUndo';
import { planComposerSend } from '../../../core/gateway/roomSendPlan';
import { roomSendFailureKey } from '../../../core/gateway/roomSendFailure';
import { buildRoomMentionCandidates } from '../../../core/gateway/roomMentions';
import { useRoomMembers } from '../../../core/gateway/useRoomMembers';
import { CommandMenuPopover } from './CommandMenuPopover';
import { ComposerSelectionToolbar } from './ComposerSelectionToolbar';
import { ModelSelectorPopover } from './ModelSelectorPopover';
import { EffortPopover, formatEffortLabel } from './EffortPopover';
import { resolveModelEffortProfile } from '@/core/composer/modelEffortCapabilities';
import { PermissionPopover } from './PermissionPopover';
import { ConnectorsPopover } from './ConnectorsPopover';
import { VibeHeartField } from '../workspace/VibeHeartField';
import {
  playVoiceWakeCue,
  shouldTriggerVibeHearts,
  triggerVibeHeartsBurst,
} from '../../../core/motion/CompletionSoundBus';
import { triggerHaptic } from '@zavorth/ui';
import { MentionPopover } from './MentionPopover';
import { ForgeProposalCardDock } from './ForgeProposalCardDock';
import { SessionBranchTreePopover } from '../workspace/SessionBranchTreePopover';
import { ComposerUrlDialog } from './ComposerUrlDialog';
import { BranchSwitcherPopover } from './BranchSwitcherPopover';
import {
  $repoBranchesByCwd,
  loadRepoBranches,
} from '@/core/workspace/codingStatusStore';
import { captureScreenAttachment } from '@/core/composer/captureScreenAttachment';
import {
  formatComposerUrlToken,
  insertComposerToken,
} from '@/core/composer/composerUrl';
import {
  createComposerDragGhost,
  describeComposerDragGhost,
  type ComposerDragGhost,
  type ComposerDragGhostDescriptor,
} from '@/core/composer/dragGhost';
import { openSurface } from '@/core/shell/SurfaceBus';
import {
  buildSkillSlashCandidates,
  formatSkillSlashInvocation,
  type ComposerSlashCandidate,
} from '@/core/composer/skillSlashCommands';
import {
  $activeExecutionHarness,
  cycleExecutionHarness,
  formatHarnessPromptPrefix,
  getExecutionHarnessOption,
} from '@/core/composer/executionHarnessStore';
import {
  applyHistoryRecallHit,
  extractHistoryRecallQuery,
  searchLocalSessionHistory,
  type HistoryRecallHit,
} from '@/core/composer/historyRecallHelper';
import {
  $composerSuggestionsBySession,
  clearComposerSuggestions,
  composerSuggestionKey,
  dismissComposerSuggestion,
  offerComposerSuggestions,
  type ComposerSuggestion,
} from '@/core/composer/composerSuggestions';
import { learnCompletion, predictCompletion } from '@/core/composer/predictiveSuggestions';
import {
  missingRequiredSlashArgument,
  resolveSlashStage,
  withSlashArgument,
} from '@/core/composer/slashArgumentStages';
import {
  clearSessionDraft,
  getSessionDraft,
  setSessionDraft,
} from '@/core/composer/sessionDraftStore';
import { resetPromptHistory } from '@/core/composer/promptHistoryStore';
import { IPC_CHANNELS } from '../../../core/contracts/IpcContracts.js';
import { LiveTalkDockedCard, type LiveTalkTurnPhase } from './LiveTalkDockedCard';
import { ProviderIcon } from './ProviderIcons';
import { ComposerQueueTray } from './ComposerQueueTray';
import { ComposerStatusStack } from './ComposerStatusStack';
import { VoiceWaveformBar } from './VoiceWaveformBar';
import { ApprovalDock, ValueRequestDock } from './ApprovalDock';
import { ClarifyDock } from './ClarifyDock';
import {
  CheckpointBadge,
  ContextCompactionNotice,
  normalizeEffortAlias,
  StatusStack,
  useComposerDraftUndo,
  useToast,
  useTranslator,
  type ChatAttachment,
  type ChatAttachmentKind,
  type MessageKey,
} from '@zavorth/ui';
import type { ComposerDraftAttachment } from '@zavorth/core';
import {
  checkpointsStore,
  compactionNoticeStore,
  dismissStatusStackItem,
  statusStackGroupsStore,
} from '../../../core/shell/LayoutBus';
import { usePromptHistory } from './usePromptHistory';
import { rendererLogger } from '../../../core/logging/rendererLogger.js';

interface SpeechRecognitionAlternative {
  readonly transcript: string;
  readonly confidence: number;
}

interface SpeechRecognitionResult {
  readonly isFinal: boolean;
  readonly length: number;
  readonly [index: number]: SpeechRecognitionAlternative | undefined;
}

interface SpeechRecognitionResultList {
  readonly length: number;
  readonly [index: number]: SpeechRecognitionResult | undefined;
}

interface SpeechRecognitionEventLike {
  readonly resultIndex: number;
  readonly results: SpeechRecognitionResultList;
}

interface SpeechRecognitionErrorEventLike {
  readonly error: string;
  readonly message?: string;
}

interface SpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionInstance;

interface SpeechRecognitionWindow extends Window {
  readonly SpeechRecognition?: SpeechRecognitionConstructor;
  readonly webkitSpeechRecognition?: SpeechRecognitionConstructor;
}

export interface TwoLineComposerConversationMode {
  readonly placeholder?: string;
  readonly sendButtonSrLabel?: string;
  readonly disabled?: boolean;
  readonly hasExternalAttachments?: boolean;
  readonly mentionOptions?: readonly {
    readonly id: string;
    readonly handle: string;
    readonly label: string;
    readonly type?: 'person' | 'agent';
  }[];
  readonly onFilesSelected?: (files: readonly File[]) => void;
  readonly onPromptChange?: (nextPrompt: string) => void;
  readonly onSend: (payload: {
    readonly text: string;
    readonly attachments: readonly ChatAttachment[];
  }) => Promise<boolean>;
}

export interface ComposerProps {
  readonly isRunning?: boolean;
  readonly onStop?: () => void;
  readonly initialPrompt?: string;
  readonly onTriggerPick?: () => void;
  readonly targetSessionId?: string;
  readonly compact?: boolean;
  readonly conversationMode?: TwoLineComposerConversationMode;
}

/**
 * A direct-send attempt that did not land: the conversation backend returned a
 * non-accepted status (the delivery status union is
 * `accepted | dispatched | partial | rejected`, so anything outside the
 * accepted set is a failure) or delivery/persistence threw.
 * `bubbleAppended` is observed from the transcript stores: it is true when a
 * user bubble reached `sessionsStore`/`chatMessagesStore` during the attempt
 * (the local path appends optimistically before the outcome is known). When
 * true the composer draft must not be restored — resending would duplicate
 * the bubble, which already carries its text, attachments, and retry state.
 * When false nothing was appended (pre-append validation/persistence or a
 * gateway rejection before any local append) and keeping the draft is safe.
 */
class DirectSendFailure extends Error {
  readonly bubbleAppended: boolean;
  readonly originalError: unknown;

  constructor(message: string, bubbleAppended: boolean, originalError?: unknown) {
    super(message);
    this.name = 'DirectSendFailure';
    this.bubbleAppended = bubbleAppended;
    this.originalError = originalError;
  }
}

function isDirectSendFailure(error: unknown): error is DirectSendFailure {
  return error instanceof DirectSendFailure;
}

/** Mirrors the room branch: only these delivery statuses mean the send landed. */
function isAcceptedConversationStatus(status: string): boolean {
  return status === 'accepted' || status === 'dispatched' || status === 'partial';
}

function countUserMessagesForSession(sessionId: string): number {
  const session =
    sessionsStore.get().find((candidate) => candidate.id === sessionId) ??
    botSessionsStore.get().find((candidate) => candidate.id === sessionId);
  return session?.messages.filter((message) => message.role === 'user').length ?? 0;
}

function countChatUserMessages(): number {
  return chatMessagesStore.get().filter((message) => message.role === 'user').length;
}

const MAX_DIRECT_PASTE_BYTES = 65_536;
const MAX_INLINE_DATA_URL_BYTES = 20 * 1024 * 1024;

function formatCompactTokens(tokens: number): string {
  if (!Number.isFinite(tokens) || tokens <= 0) return '0';
  if (tokens >= 1_000_000) {
    const millions = tokens / 1_000_000;
    return `${Number.isInteger(millions) ? millions : millions.toFixed(1)}M`;
  }
  if (tokens >= 1_000) {
    const kilo = tokens / 1_000;
    return `${Number.isInteger(kilo) ? kilo : kilo.toFixed(1)}k`;
  }
  return String(Math.round(tokens));
}

const TEXT_EXTENSIONS = new Set([
  '.txt',
  '.md',
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.json',
  '.yaml',
  '.yml',
  '.toml',
  '.env',
  '.sh',
  '.py',
  '.rs',
  '.go',
  '.html',
  '.css',
  '.scss',
  '.csv',
  '.xml',
  '.sql',
]);

const EXTENSION_MIME_FALLBACKS: Readonly<Record<string, string>> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.avif': 'image/avif',
  '.bmp': 'image/bmp',
  '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.flac': 'audio/flac',
  '.opus': 'audio/opus',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.mkv': 'video/x-matroska',
  '.avi': 'video/x-msvideo',
  '.pdf': 'application/pdf',
  '.json': 'application/json',
  '.md': 'text/markdown',
  '.txt': 'text/plain',
  '.csv': 'text/csv',
  '.html': 'text/html',
};

function getFileExtension(fileName: string): string {
  const dotIdx = fileName.lastIndexOf('.');
  return dotIdx >= 0 ? fileName.slice(dotIdx).toLowerCase() : '';
}

function detectFileKindAndMime(file: File): {
  readonly kind: ChatAttachmentKind;
  readonly mimeType: string;
} {
  const ext = getFileExtension(file.name);
  const rawMime = file.type?.trim().toLowerCase() || EXTENSION_MIME_FALLBACKS[ext] || 'application/octet-stream';
  if (rawMime.startsWith('image/')) {
    return { kind: 'image', mimeType: rawMime };
  }
  if (rawMime.startsWith('audio/')) {
    return { kind: 'audio', mimeType: rawMime };
  }
  if (rawMime.startsWith('video/')) {
    return { kind: 'video', mimeType: rawMime };
  }
  return { kind: 'file', mimeType: rawMime };
}

function readBlobAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('FileReader did not produce a Data URL string'));
      }
    };
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read file as Data URL'));
    reader.readAsDataURL(blob);
  });
}

function readBlobAsText(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('FileReader did not produce a text string'));
      }
    };
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read file as text'));
    reader.readAsText(blob);
  });
}

async function readFileAsChatAttachment(
  file: File,
  origin: 'upload' | 'paste',
): Promise<ChatAttachment> {
  const { kind, mimeType } = detectFileKindAndMime(file);
  const ext = getFileExtension(file.name);
  const id = `att-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const fileWithPath = file as File & { readonly path?: string };
  const filePath =
    typeof fileWithPath.path === 'string' && fileWithPath.path.trim()
      ? fileWithPath.path.trim()
      : undefined;
  const fallbackName =
    file.name && file.name.trim()
      ? file.name.trim()
      : `pasted-${kind}-${Date.now()}.${mimeType.split('/')[1] || 'bin'}`;

  let dataUrl: string | undefined;
  let previewText: string | undefined;

  const isTextCandidate =
    TEXT_EXTENSIONS.has(ext) || mimeType.startsWith('text/') || mimeType === 'application/json';

  if (isTextCandidate && file.size <= MAX_DIRECT_PASTE_BYTES) {
    try {
      previewText = await readBlobAsText(file);
    } catch (error) { rendererLogger.debug('Fallback to binary dataUrl read below', error); }
  }

  if (file.size <= MAX_INLINE_DATA_URL_BYTES) {
    try {
      dataUrl = await readBlobAsDataUrl(file);
    } catch (error) { rendererLogger.debug('Keep metadata-only attachment if FileReader fails in restricted environment', error); }
  }

  return {
    id,
    kind,
    name: fallbackName,
    mimeType,
    ...(dataUrl ? { dataUrl, url: dataUrl } : {}),
    ...(filePath ? { filePath } : {}),
    sizeBytes: file.size,
    ...(previewText !== undefined ? { previewText } : {}),
    origin,
  };
}

const COMPACT_PERMISSION_KEYS: Readonly<Record<string, MessageKey>> = {
  'Workspace Auto': 'composer.permission.autoEdit',
  Auto: 'composer.permission.autoEdit',
  'Workspace Write': 'composer.permission.autoEdit',
  Guarded: 'composer.permission.ask',
  'Read-only': 'composer.permission.read',
  'Plan Mode': 'composer.permission.plan',
  Plan: 'composer.permission.plan',
  'Full Access': 'composer.permission.full',
};

function formatCompactModeLabel(
  mode: string,
  t: (key: MessageKey, values?: Record<string, string | number>) => string,
): string {
  const key = COMPACT_PERMISSION_KEYS[mode];
  return key ? t(key) : mode;
}

/** Installed-skill slash discovery is cached briefly across mounts (legacy catalogs used a long TTL; skills change rarely). */
const SKILL_SLASH_CACHE_TTL_MS = 5 * 60 * 1000;
let skillSlashCache: { readonly at: number; readonly candidates: readonly ComposerSlashCandidate[] } | null = null;

/** Every built-in slash id — skills must never shadow these. */
const BUILTIN_SLASH_IDS: readonly string[] = [
  '/deepresearch',
  '/roundtable',
  '/focus',
  '/split',
  '/usage',
  '/connectors',
  '/export',
  '/rewind',
  '/tree',
  '/plugins',
  '/new',
  '/reset',
  '/stop',
  '/model',
  '/branch',
  '/fork',
  '/title',
  '/yolo',
  '/resume',
  '/sessions',
  '/switch',
  '/help',
  '/commands',
  '/pet',
  '/compress',
  '/compact',
  '/btw',
];

export const TwoLineComposer: React.FC<ComposerProps> = ({
  isRunning = false,
  onStop,
  initialPrompt = '',
  onTriggerPick,
  targetSessionId,
  compact = false,
  conversationMode,
}) => {
  const t = useTranslator();
  const toast = useToast();
  const openRoomId = useStore(activeGroupIdStore);
  const storeActiveSessionId = useStore(activeSessionIdStore);
  const activeSessionId = targetSessionId || storeActiveSessionId;
  const skipPickedAttachmentEffectRef = useRef(false);
  const lastAppliedPickedRef = useRef<ReturnType<typeof pickedElementStore.get>>(null);

  const syncPickedFromAttachments = useCallback(
    (nextAttachments: readonly ComposerDraftAttachment[]) => {
      const elAtt = nextAttachments.find((item) => item.kind === 'element');
      const current = pickedElementStore.get();
      if (elAtt) {
        const selector = elAtt.selector ?? elAtt.name;
        if (current?.selector !== selector) {
          skipPickedAttachmentEffectRef.current = true;
          attachPickedElement({
            id: elAtt.elementId ?? `el-${selector}`,
            selector,
            tag: elAtt.tag ?? 'element',
            text: elAtt.text ?? elAtt.summary ?? '',
            summary: elAtt.summary ?? selector,
          });
          lastAppliedPickedRef.current = pickedElementStore.get();
        }
      } else if (current) {
        skipPickedAttachmentEffectRef.current = true;
        lastAppliedPickedRef.current = null;
        attachPickedElement(null);
      }
    },
    [],
  );

  const [liveTalkOpen, setLiveTalkOpen] = useState(false);
  const [liveTalkPhase, setLiveTalkPhase] = useState<LiveTalkTurnPhase>('listening');

  const {
    draft: prompt,
    setDraft: setPrompt,
    attachments: draftUndoAttachments,
    setAttachments: setDraftUndoAttachments,
    recordUndoPoint: recordDraftPoint,
    withUndoPoint: withDraftUndoPoint,
    handleKeyDown: handleDraftUndoKeyDown,
  } = useComposerDraftUndo({
    initialText: initialPrompt,
    sessionId: activeSessionId,
    onAttachmentsChange: syncPickedFromAttachments,
  });

  const [attachments, setAttachments] = useState<readonly ChatAttachment[]>([]);
  const [groupDeliveryUnavailable, setGroupDeliveryUnavailable] = useState(false);
  const [recentSteer, setRecentSteer] = useState<string | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);

  const selectedModel = useStore(selectedModelStore);
  const effort = useStore(effortLevelStore);
  const mode = useStore(permissionModeStore);
  const pickedElement = useStore(pickedElementStore);
  const activeWorkspace = useStore(activeWorkspaceStore);
  const repoBranchesByCwd = useStore($repoBranchesByCwd);
  const projects = useStore(projectsStore);
  const isStreaming = useStore(isStreamingStore);
  const bots = useStore(botsStore);
  const statusStackGroups = useStore(statusStackGroupsStore);
  const suggestionsBySession = useStore($composerSuggestionsBySession);
  const suggestionPills = suggestionsBySession[activeSessionId] ?? [];
  const dismissedSuggestionKeysRef = useRef<Set<string>>(new Set());
  const compactionNotice = useStore(compactionNoticeStore);
  const checkpoints = useStore(checkpointsStore);
  const roomMembers = useRoomMembers(openRoomId);

  const withDraftUndoPointRef = useRef(withDraftUndoPoint);
  withDraftUndoPointRef.current = withDraftUndoPoint;
  const previousDraftSessionIdRef = useRef<string>(activeSessionId);

  // Restore saved unsent draft when switching sessions, and persist live edits per session.
  useEffect(() => {
    if (conversationMode) return;
    const prevId = previousDraftSessionIdRef.current;
    if (prevId !== activeSessionId) {
      previousDraftSessionIdRef.current = activeSessionId;
      const restored = getSessionDraft(activeSessionId);
      if (restored !== prompt) {
        setPrompt(restored);
      }
      return;
    }
    if (activeSessionId) {
      setSessionDraft(activeSessionId, prompt);
    }
  }, [activeSessionId, conversationMode, prompt, setPrompt]);

  useEffect(() => {
    setGroupDeliveryUnavailable(false);
  }, [openRoomId]);

  useEffect(() => {
    if (skipPickedAttachmentEffectRef.current) {
      skipPickedAttachmentEffectRef.current = false;
      return;
    }
    if (!pickedElement) {
      lastAppliedPickedRef.current = null;
      return;
    }
    if (lastAppliedPickedRef.current === pickedElement) return;
    lastAppliedPickedRef.current = pickedElement;
    const elId = `el-${pickedElement.selector}`;
    withDraftUndoPointRef.current(() => {
      setDraftUndoAttachments((prev) => {
        if (prev.some((item) => item.id === elId)) return prev;
        return [
          ...prev,
          {
            id: elId,
            name: pickedElement.selector,
            kind: 'element',
            selector: pickedElement.selector,
            text: pickedElement.text,
            elementId: pickedElement.id,
            tag: pickedElement.tag,
            summary: pickedElement.summary,
          },
        ];
      });
    });
  }, [pickedElement, setDraftUndoAttachments]);

  const pendingPinAttachments = useStore($pendingPinAttachments);
  useEffect(() => {
    if (pendingPinAttachments.length === 0) return;
    const consumed = consumePendingPinAttachments();
    if (consumed.length === 0) return;
    // The receipt must list exactly the comments that ride the turn; queueing
    // here (before the draft is sent) keeps it bound to this session and lets
    // a later attach in the same turn accumulate instead of replacing.
    queueAnnotatePins(consumed, activeSessionId || null);
    withDraftUndoPointRef.current(() => {
      setDraftUndoAttachments((prev) => {
        const next = [...prev];
        for (const pin of consumed) {
          const itemId = `pin-${pin.id}`;
          if (next.some((existing) => existing.id === itemId)) continue;
          const selector = pin.identity?.selector || `pin-${pin.number}`;
          next.push({
            id: itemId,
            name: selector,
            kind: 'element',
            selector,
            text: pin.note || pin.identity?.elementText || '',
            elementId: pin.id,
            tag: pin.identity?.tagName || 'element',
            summary: formatPinSummary(pin),
          });
        }
        return next;
      });
    });
  }, [pendingPinAttachments, setDraftUndoAttachments, activeSessionId]);

  const activeServerRequest = useStore(activeServerRequestStore);
  const allServerRequests = useStore(serverRequestsStore);
  const pendingApprovals = useStore(approvalsStore);
  const activeTelemetry = useStore($activeReasoningTelemetry);
  const quotes = useStore($composerQuotes);
  const [isAnnotationHoverOpen, setIsAnnotationHoverOpen] = useState(false);
  const annotationCloseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const openAnnotationHover = () => {
    if (annotationCloseTimerRef.current) {
      clearTimeout(annotationCloseTimerRef.current);
      annotationCloseTimerRef.current = null;
    }
    setIsAnnotationHoverOpen(true);
  };

  const closeAnnotationHover = () => {
    annotationCloseTimerRef.current = setTimeout(() => {
      setIsAnnotationHoverOpen(false);
    }, 150);
  };
  const contextProjections = useStore($currentContextProjections);
  const cumulativeTokenomics = useStore($sessionCumulativeSummary);
  const tokenomicsHistory = useStore($sessionTokenomicsHistory);

  const [isRoomSending, setIsRoomSending] = useState(false);
  const [isCommandMenuOpen, setIsCommandMenuOpen] = useState(false);
  const [isBranchTreeOpen, setIsBranchTreeOpen] = useState(false);
  const [isUrlDialogOpen, setIsUrlDialogOpen] = useState(false);
  const [urlDialogValue, setUrlDialogValue] = useState('');
  const [slashIndex, setSlashIndex] = useState(0);
  const [slashDismissed, setSlashDismissed] = useState(false);

  // URL references and OS captures join the same draft the person is editing:
  // the URL lands at the caret, the capture becomes an ordinary image
  // attachment, and both respect the existing draft-undo point.
  const insertTokenAtCaret = useCallback(
    (token: string) => {
      const textarea = textareaRef.current;
      const next = insertComposerToken(
        {
          value: prompt,
          selectionStart: textarea?.selectionStart ?? null,
          selectionEnd: textarea?.selectionEnd ?? null,
        },
        token,
      );
      setPrompt(next.value);
      requestAnimationFrame(() => {
        const input = textareaRef.current;
        if (!input) return;
        input.focus({ preventScroll: true });
        input.setSelectionRange(next.caret, next.caret);
      });
    },
    [prompt],
  );

  const attachUrlReference = useCallback(
    (url: string) => {
      insertTokenAtCaret(formatComposerUrlToken(url));
      setUrlDialogValue('');
      setIsUrlDialogOpen(false);
      triggerHaptic('success');
    },
    [insertTokenAtCaret],
  );

  const handleCaptureScreen = useCallback(async () => {
    const outcome = await captureScreenAttachment();
    if (!outcome.ok) {
      triggerHaptic('error');
      toast.error(t(outcome.errorKey));
      return;
    }
    withDraftUndoPointRef.current(() => {
      setAttachments((prev) => [...prev, outcome.attachment]);
    });
    triggerHaptic('success');
  }, [t, toast]);
  const activeExecutionHarness = useStore($activeExecutionHarness);
  const activeHarnessOption = getExecutionHarnessOption(activeExecutionHarness);
  const allSessionsForRecall = useStore(sessionsStore);
  const [installedSkillSlashCandidates, setInstalledSkillSlashCandidates] = useState<
    readonly ComposerSlashCandidate[]
  >([]);

  // Empty-composer pills: the prompts this session already sent, newest
  // first, minus anything the person dismissed in this visit. They are a
  // shortcut back into context, not an autopilot.
  useEffect(() => {
    if (!activeSessionId) return;
    if (prompt.trim()) {
      clearComposerSuggestions(activeSessionId);
      return;
    }
    if (attachments.length > 0 || pickedElement) return;

    const session = allSessionsForRecall.find((item) => item.id === activeSessionId);
    if (!session) return;

    const seen = new Set<string>();
    const recent: ComposerSuggestion[] = [];
    for (let index = session.messages.length - 1; index >= 0 && recent.length < 2; index -= 1) {
      const message = session.messages[index];
      if (!message || message.role !== 'user') continue;
      const text = message.content.trim();
      if (!text || seen.has(text)) continue;
      const key = `history:${text}`;
      if (dismissedSuggestionKeysRef.current.has(key)) continue;
      seen.add(text);
      recent.push({ id: text, provider: 'history', text, kind: 'prompt' });
    }
    offerComposerSuggestions(activeSessionId, recent);
  }, [activeSessionId, prompt, attachments.length, pickedElement, allSessionsForRecall]);

  const acceptSuggestionPill = (suggestion: ComposerSuggestion): void => {
    setPrompt(suggestion.text);
    clearComposerSuggestions(activeSessionId);
    requestAnimationFrame(() => {
      const element = textareaRef.current;
      if (!element) return;
      element.focus();
      element.setSelectionRange(suggestion.text.length, suggestion.text.length);
    });
  };

  const dismissSuggestionPill = (suggestion: ComposerSuggestion): void => {
    dismissedSuggestionKeysRef.current.add(composerSuggestionKey(suggestion));
    dismissComposerSuggestion(activeSessionId, composerSuggestionKey(suggestion));
  };

  useEffect(() => {
    if (skillSlashCache && Date.now() - skillSlashCache.at < SKILL_SLASH_CACHE_TTL_MS) {
      setInstalledSkillSlashCandidates(skillSlashCache.candidates);
      return;
    }
    let active = true;
    void desktopBridge
      .marketplaceListSkills()
      .then((skills) => {
        if (!active || !Array.isArray(skills)) return;
        const candidates = buildSkillSlashCandidates(skills, new Set(BUILTIN_SLASH_IDS));
        skillSlashCache = { at: Date.now(), candidates };
        setInstalledSkillSlashCandidates(candidates);
      })
      .catch(() => {
        // Installed skill discovery is optional; keep built-in slash commands.
      });
    return () => {
      active = false;
    };
  }, []);
  const [connectorsFilter, setConnectorsFilter] = useState('');
  const [isModelOpen, setIsModelOpen] = useState(false);
  const [isPermissionOpen, setIsPermissionOpen] = useState(false);
  const [isConnectorsOpen, setIsConnectorsOpen] = useState(false);
  const [isWorkspaceMenuOpen, setIsWorkspaceMenuOpen] = useState(false);
  const [isBranchSwitcherOpen, setIsBranchSwitcherOpen] = useState(false);
  const [isEffortPanelOpen, setIsEffortPanelOpen] = useState(false);
  const [isContextPopoverOpen, setIsContextPopoverOpen] = useState(false);
  const [webSearchSessions, setWebSearchSessions] = useState<Readonly<Record<string, boolean>>>(() => {
    try {
      if (typeof localStorage !== 'undefined') {
        const raw = localStorage.getItem('zavorth:session-web-search');
        if (raw) return JSON.parse(raw) as Record<string, boolean>;
      }
    } catch (error) { rendererLogger.debug('ignore storage errors', error); }
    return {};
  });
  const [isRecordingVoice, setIsRecordingVoice] = useState(false);

  const commandRef = useRef<HTMLDivElement>(null);
  const modelRef = useRef<HTMLDivElement>(null);
  const permissionRef = useRef<HTMLDivElement>(null);
  const connectorsRef = useRef<HTMLDivElement>(null);
  const workspaceMenuRef = useRef<HTMLDivElement>(null);
  const branchSwitcherRef = useRef<HTMLDivElement>(null);
  const effortPanelRef = useRef<HTMLDivElement>(null);
  const contextPopoverRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const preDictationPromptRef = useRef<string>('');
  const [interimTranscript, setInterimTranscript] = useState<string>('');
  const abortDictationRef = useRef<boolean>(false);
  const lastEscTimeRef = useRef<number>(0);
  const steerTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rawPasteMetaRef = useRef<Map<string, { readonly rawText: string; readonly lineCount: number }>>(
    new Map(),
  );
  const dragDepthRef = useRef(0);
  const dragGhostRef = useRef<ComposerDragGhost | null>(null);

  const destroyDragGhost = useCallback(() => {
    dragGhostRef.current?.destroy();
    dragGhostRef.current = null;
  }, []);

  const dragGhostLabel = useCallback(
    (descriptor: ComposerDragGhostDescriptor): string => {
      if (descriptor.kind === 'files') {
        return descriptor.fileCount > 1
          ? `${t('composer.dropzone.title')} · ${descriptor.fileCount}`
          : t('composer.dropzone.title');
      }
      return descriptor.kind === 'url' ? descriptor.host : descriptor.snippet;
    },
    [t],
  );

  // A chip follows the pointer while a supported payload hovers the composer,
  // and disappears when the drag leaves, drops, or ends anywhere in the window.
  const syncDragGhost = useCallback(
    (event: React.DragEvent<HTMLDivElement>) => {
      const descriptor = describeComposerDragGhost(event.dataTransfer);
      if (!descriptor) return;
      if (!dragGhostRef.current) {
        dragGhostRef.current = createComposerDragGhost(dragGhostLabel(descriptor));
      }
      dragGhostRef.current.moveTo(event.clientX, event.clientY);
    },
    [dragGhostLabel],
  );

  useEffect(() => {
    window.addEventListener('dragend', destroyDragGhost);
    window.addEventListener('drop', destroyDragGhost);
    return () => {
      window.removeEventListener('dragend', destroyDragGhost);
      window.removeEventListener('drop', destroyDragGhost);
      destroyDragGhost();
    };
  }, [destroyDragGhost]);

  const injectedAttachment = useStore($composerAttachmentInjection);
  const lastAttachmentNonceRef = useRef(0);
  const [cameraOpen, setCameraOpen] = useState(false);

  useEffect(() => {
    if (!injectedAttachment || injectedAttachment.nonce <= lastAttachmentNonceRef.current) return;
    lastAttachmentNonceRef.current = injectedAttachment.nonce;

    const { attachment, rawText, lineCount } = injectedAttachment;
    rawPasteMetaRef.current.set(attachment.id, { rawText, lineCount });
    setAttachments((prev) => {
      if (attachment.url) {
        const filtered = prev.filter((item) => item.url !== attachment.url);
        return [...filtered, attachment];
      }
      return [...prev, attachment];
    });
    requestAnimationFrame(() => {
      textareaRef.current?.focus();
    });
  }, [injectedAttachment]);

  const composerFileAttachmentHandlerRef = useRef<(files: readonly NativePickedFile[]) => boolean>(
    () => false,
  );
  composerFileAttachmentHandlerRef.current = (files: readonly NativePickedFile[]): boolean => {
    if (files.length === 0) return false;
    const names = files.map((file) => file.name).join(', ');
    const nextAttachments: ChatAttachment[] = files.map((file, index) => ({
      id: `file-${Date.now()}-${index}-${file.name}`,
      kind: 'file',
      name: file.name,
      mimeType: 'application/octet-stream',
      filePath: file.path,
    }));
    setAttachments((prev) => [...prev, ...nextAttachments]);
    setPrompt((prev) => `${prev.trim()} @${names} `.trimStart());
    return true;
  };

  useEffect(
    () =>
      registerComposerFileAttachmentConsumer({
        sessionId: activeSessionId || undefined,
        attach: (files) => composerFileAttachmentHandlerRef.current(files),
      }),
    [activeSessionId],
  );

  const isBusy = isStreaming || isRunning;

  const dispatchThroughConversation = useCallback(
    async (
      messageText: string,
      elementContext?: { readonly selector: string; readonly text: string; readonly outerHtml?: string },
      attachedItems?: readonly ChatAttachment[],
    ): Promise<Awaited<ReturnType<typeof sendConversationMessage>>> => {
      const selected = selectedConversationStore.get();
      let sessionId = targetSessionId || activeSessionIdStore.get();
      // Baseline user-bubble counts so a failure can tell whether the
      // optimistic bubble was already appended during this attempt (see
      // DirectSendFailure). Captured after target resolution, before sending.
      let baseline: {
        readonly sessionId: string;
        readonly userCount: number;
        readonly chatUserCount: number;
      } | null = null;
      const bubbleAppendedSinceBaseline = (): boolean => {
        if (!baseline) return false;
        if (countUserMessagesForSession(baseline.sessionId) > baseline.userCount) return true;
        return (
          chatSessionIdStore.get() === baseline.sessionId &&
          countChatUserMessages() > baseline.chatUserCount
        );
      };
      try {
        if (!sessionId && !(selected && selected.kind === 'direct' && (!targetSessionId || selected.sessionId === targetSessionId))) {
          sessionId = await createNewSession(messageText.trim().slice(0, 48) || 'New Session');
        }
        // The row's exact owner decides the plane. A cached selection is only
        // reused when it names that same plane, so a restored gateway session
        // cannot be bound to the local plane by the boot-time selection.
        const session = sessionId ? findSessionById(sessionId) : undefined;
        const backend = resolveConversationBackend(
          session?.owner,
          getWorkspaceGatewayPort().isLive(),
        );
        const selectedMatches =
          selected?.kind === 'direct' &&
          (!targetSessionId || selected.sessionId === targetSessionId) &&
          selected.backend === backend;
        const target =
          selected && selectedMatches
            ? selected
            : sessionId
              ? createDirectConversationTarget({ id: sessionId, backend })
              : null;
        if (!target) {
          throw new DirectSendFailure('No direct conversation target is available.', false);
        }
        if (target.kind === 'direct') {
          baseline = {
            sessionId: target.sessionId,
            userCount: countUserMessagesForSession(target.sessionId),
            chatUserCount: countChatUserMessages(),
          };
        }
        const conversationAttachments = toConversationAttachments(attachedItems);
        const result = await sendConversationMessage({
          target,
          message: messageText,
          ...(elementContext ? { elementContext } : {}),
          ...(conversationAttachments ? { attachments: conversationAttachments } : {}),
        });
        // The service returns (does not throw) non-accepted receipts such as
        // `rejected`; inspecting the status here keeps every caller from
        // mistaking a rejected send for a successful one.
        if (!isAcceptedConversationStatus(result.status)) {
          throw new DirectSendFailure(
            `Conversation backend returned status "${result.status}".`,
            bubbleAppendedSinceBaseline(),
            result,
          );
        }
        return result;
      } catch (error: unknown) {
        if (error instanceof DirectSendFailure) throw error;
        throw new DirectSendFailure(
          error instanceof Error ? error.message : String(error),
          bubbleAppendedSinceBaseline(),
          error,
        );
      }
    },
    [targetSessionId],
  );

  const reportDirectDispatchFailure = (error: unknown) => {
    toast.error(t('conversations.sendFailed'));
    rendererLogger.error(
      '[TwoLineComposer] Failed to dispatch prompt:',
      isDirectSendFailure(error) ? error.originalError : error,
    );
  };

  // Composer queue and draft undo integration
  const composerUndo = useComposerQueueUndo({
    sessionKey: activeSessionId,
    isBusy,
    isOnline: true,
    onDispatchQueuedEntry: async (entry) => {
      try {
        await dispatchThroughConversation(entry.text);
        return true;
      } catch (error: unknown) {
        // A failed bubble already in the transcript carries its own retry, so
        // the queued entry is done; only retry the drain when nothing was
        // appended. (The drain hook logs the failure itself.)
        return isDirectSendFailure(error) && error.bubbleAppended;
      }
    },
    getDraftSnapshot: () => ({
      text: prompt,
      caret: textareaRef.current?.selectionStart ?? prompt.length,
    }),
    applyDraftSnapshot: (snapshot) => {
      setPrompt(snapshot.text);
      requestAnimationFrame(() => {
        if (textareaRef.current) {
          textareaRef.current.selectionStart = snapshot.caret;
          textareaRef.current.selectionEnd = snapshot.caret;
        }
      });
    },
    editorRef: textareaRef,
  });

  // When edit begins on a queued entry, populate composer draft
  const editingEntry = composerUndo.queueState.editingEntry;
  useEffect(() => {
    if (editingEntry) {
      setPrompt(editingEntry.originalText);
      textareaRef.current?.focus();
    }
  }, [editingEntry]);

  const { handleHistoryKeyDown } = usePromptHistory({
    prompt,
    setPrompt,
    textareaRef,
    sessionId: activeSessionId,
  });

  // Mention autocomplete
  const [mentionQuery, setMentionQuery] = useState<MentionQuery | null>(null);
  const [mentionIndex, setMentionIndex] = useState(0);
  const desktopWidgetsMap = useStore($desktopWidgets);
  const mentionCandidates = useMemo(
    () =>
      conversationMode?.mentionOptions
        ? conversationMode.mentionOptions.map((option): MentionCandidate => ({
            id: option.id,
            handle: option.handle,
            name: option.label,
            role: option.type ?? '',
          }))
        : openRoomId
          ? buildRoomMentionCandidates(roomMembers.members, (sessionId) => {
              const member = roomMembers.members.find(
                (item) => item.sessionId === sessionId,
              );
              return member?.displayName ?? t('room.member.unnamed');
            })
          : buildContextMentionCandidates({
              bots: bots ?? [],
              widgets: Object.values(desktopWidgetsMap).map((widget) => ({
                id: widget.id ?? widget.title,
                title: widget.title,
                template: widget.template,
              })),
              sessions: allSessionsForRecall.map((s) => ({
                id: s.id,
                title: s.title,
              })),
              activeSessionId,
            }),
    [
      activeSessionId,
      allSessionsForRecall,
      bots,
      conversationMode?.mentionOptions,
      desktopWidgetsMap,
      openRoomId,
      roomMembers.members,
      t,
    ],
  );
  const mentionMatches = useMemo(
    () => (mentionQuery ? filterMentionCandidates(mentionCandidates, mentionQuery.text) : []),
    [mentionCandidates, mentionQuery],
  );
  const isMentionOpen = mentionQuery !== null && mentionMatches.length > 0;

  const contextChips = useMemo(() => {
    const seen = new Set<string>();
    const chips: Array<{
      readonly handle: string;
      readonly kind: 'file' | 'git' | 'terminal';
      readonly tokens: number;
    }> = [];
    const regex = /(?:^|\s)@([\w./-]+)/g;
    let match: RegExpExecArray | null = regex.exec(prompt);
    while (match !== null) {
      const handle = match[1];
      if (handle && !seen.has(handle)) {
        seen.add(handle);
        const lower = handle.toLowerCase();
        const kind: 'file' | 'git' | 'terminal' =
          lower === 'git' || lower.startsWith('git:')
            ? 'git'
            : lower === 'terminal' || lower.startsWith('term')
              ? 'terminal'
              : 'file';
        const tokens =
          kind === 'git'
            ? 240
            : kind === 'terminal'
              ? 180
              : Math.max(120, Math.min(2400, handle.length * 42));
        chips.push({ handle, kind, tokens });
      }
      match = regex.exec(prompt);
    }
    return chips;
  }, [prompt]);

  const totalContextTokens = useMemo(
    () => contextChips.reduce((sum, chip) => sum + chip.tokens, 0),
    [contextChips],
  );

  const handleRemoveContextChip = useCallback(
    (handle: string) => {
      const escaped = handle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const next = prompt
        .replace(new RegExp(`(^|\\s)@${escaped}(?=\\s|$)`, 'g'), '$1')
        .replace(/\s{2,}/g, ' ')
        .trimStart();
      setPrompt(next);
    },
    [prompt],
  );

  useEffect(() => {
    void initRuntimeSync();
  }, []);

  useEffect(() => {
    if (initialPrompt) {
      setPrompt(initialPrompt);
    }
  }, [initialPrompt]);

  // Auto-grow textarea height up to 180px
  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      const computedHeight = Math.min(Math.max(textareaRef.current.scrollHeight, 24), 180);
      textareaRef.current.style.height = `${computedHeight}px`;
    }
  }, [prompt]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (commandRef.current && !commandRef.current.contains(target)) setIsCommandMenuOpen(false);
      if (modelRef.current && !modelRef.current.contains(target)) setIsModelOpen(false);
      if (permissionRef.current && !permissionRef.current.contains(target)) setIsPermissionOpen(false);
      if (effortPanelRef.current && !effortPanelRef.current.contains(target)) setIsEffortPanelOpen(false);
      if (connectorsRef.current && !connectorsRef.current.contains(target)) setIsConnectorsOpen(false);
      if (workspaceMenuRef.current && !workspaceMenuRef.current.contains(target)) setIsWorkspaceMenuOpen(false);
      if (branchSwitcherRef.current && !branchSwitcherRef.current.contains(target)) setIsBranchSwitcherOpen(false);
      if (effortPanelRef.current && !effortPanelRef.current.contains(target)) setIsEffortPanelOpen(false);
      if (contextPopoverRef.current && !contextPopoverRef.current.contains(target)) setIsContextPopoverOpen(false);
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    const onPrefill = (event: Event): void => {
      const detail = (event as CustomEvent<{ readonly text?: string }>).detail;
      if (typeof detail?.text === 'string') {
        setPrompt(detail.text);
        requestAnimationFrame(() => {
          const el = textareaRef.current;
          if (el) {
            el.focus();
            el.setSelectionRange(detail.text!.length, detail.text!.length);
          }
        });
      }
    };
    const onFocusComposer = (): void => {
      requestAnimationFrame(() => {
        textareaRef.current?.focus();
      });
    };
    // Type-to-focus: a printable key with no editable owning focus lands
    // in the composer (character included), unless a dialog is up.
    const onTypeToFocus = (event: KeyboardEvent): void => {
      if (!shouldTypeToFocus(event, document)) {
        return;
      }
      const textarea = textareaRef.current;
      if (!textarea) {
        return;
      }
      event.preventDefault();
      setPrompt((prev) => prev + event.key);
      requestAnimationFrame(() => {
        textarea.focus();
        const end = textarea.value.length;
        textarea.setSelectionRange(end, end);
      });
    };
    window.addEventListener('zavorth:prefill-composer', onPrefill);
    window.addEventListener('zavorth:focus-composer', onFocusComposer);
    window.addEventListener('keydown', onTypeToFocus);
    return () => {
      window.removeEventListener('zavorth:prefill-composer', onPrefill);
      window.removeEventListener('zavorth:focus-composer', onFocusComposer);
      window.removeEventListener('keydown', onTypeToFocus);
    };
  }, []);

  const closeAllPopovers = () => {
    setIsCommandMenuOpen(false);
    setIsModelOpen(false);
    setIsPermissionOpen(false);
    setIsEffortPanelOpen(false);
    setIsConnectorsOpen(false);
    setIsWorkspaceMenuOpen(false);
    setIsBranchSwitcherOpen(false);
    setIsEffortPanelOpen(false);
    setIsContextPopoverOpen(false);
  };

  // Double-Esc on empty composer: trigger rewind picker modal
  useEffect(() => {
    const handleWindowKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (
        textareaRef.current &&
        (document.activeElement === textareaRef.current || document.activeElement === document.body)
      ) {
        const hasOpenPopover =
          isCommandMenuOpen ||
          isModelOpen ||
          isPermissionOpen ||
          isConnectorsOpen ||
          isWorkspaceMenuOpen ||
          isBranchSwitcherOpen ||
          isEffortPanelOpen ||
          isContextPopoverOpen ||
          isMentionOpen;

        if (hasOpenPopover) {
          closeAllPopovers();
          setMentionQuery(null);
          lastEscTimeRef.current = 0;
          return;
        }

        // Focus on chrome (not the textarea): Esc still stops the turn.
        // The textarea handler owns Esc while the composer is focused, so
        // one Esc press cancels exactly once.
        if (
          document.activeElement === document.body &&
          isBusy &&
          pendingApprovals.length === 0 &&
          !activeServerRequest
        ) {
          cancelActiveStream();
          onStop?.();
          lastEscTimeRef.current = 0;
          return;
        }

        if (prompt.trim() === '') {
          const now = Date.now();
          if (now - lastEscTimeRef.current <= 450) {
            lastEscTimeRef.current = 0;
            if (typeof window !== 'undefined') {
              window.dispatchEvent(new CustomEvent('zavorth:open-rewind-picker'));
            }
          } else {
            lastEscTimeRef.current = now;
          }
        }
      }
    };

    window.addEventListener('keydown', handleWindowKeyDown);
    return () => window.removeEventListener('keydown', handleWindowKeyDown);
  }, [
    isCommandMenuOpen,
    isModelOpen,
    isPermissionOpen,
    isConnectorsOpen,
    isWorkspaceMenuOpen,
    isEffortPanelOpen,
    isContextPopoverOpen,
    isMentionOpen,
    prompt,
    isBusy,
    pendingApprovals,
    activeServerRequest,
    onStop,
  ]);

  const ingestFiles = useCallback((files: readonly File[], origin: 'upload' | 'paste') => {
    if (files.length === 0) return;
    void Promise.all(files.map((file) => readFileAsChatAttachment(file, origin))).then(
      (loaded) => {
        if (loaded.length > 0) {
          setAttachments((prev) => [...prev, ...loaded]);
        }
      },
    );
  }, []);

  const deliverToMentionedAgents = (
    message: string,
    attachedItems?: readonly ChatAttachment[],
  ) => {
    if (!message && (!attachedItems || attachedItems.length === 0)) return;
    const activeBotId = getActiveSession()?.botId;
    for (const mention of resolveMentions(message, mentionCandidates)) {
      if (mention.botId === activeBotId) continue;
      const agent = mentionCandidates.find((candidate) => candidate.id === mention.botId);
      void deliverPromptToBot(mention.botId, message, attachedItems).catch((error: unknown) => {
        toast.error(t('composer.mention.deliveryFailed'), {
          description: agent?.name ?? mention.handle,
          duration: 8000,
        });
        rendererLogger.error('Failed to deliver mention:', error);
      });
    }
  };

  const sendToRoom = (
    groupId: string,
    message: string,
    attachedItems?: readonly ChatAttachment[],
  ): void => {
    if (isRoomSending) return;
    setIsRoomSending(true);
    setMentionQuery(null);
    closeAllPopovers();
    chatStreamingStore.set(true);

    const conversationAttachments = toConversationAttachments(attachedItems);
    const selected = selectedConversationStore.get();
    const roomTarget =
      selected && selected.kind === 'channel' && selected.groupId === groupId
        ? selected
        : createRoomConversationTarget({
            id: groupId,
            memberSessionIds: activeGroupMembersStore.get() ?? [],
          });
    void sendConversationMessage({
      target: roomTarget,
      message,
      ...(conversationAttachments ? { attachments: conversationAttachments } : {}),
    }).then(
      (result) => {
        const accepted =
          result.status === 'accepted' ||
          result.status === 'dispatched' ||
          result.status === 'partial';
        if (!accepted) {
          chatStreamingStore.set(false);
          setIsRoomSending(false);
          setGroupDeliveryUnavailable(true);
          toast.error(t('composer.room.sendFailed'));
          return;
        }
        if (!isSelectedConversationTarget(roomTarget)) {
          chatMessagesStore.set([
            ...chatMessagesStore.get(),
            {
              id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              role: 'user',
              content: message,
              timestamp: Date.now(),
              ...(attachedItems && attachedItems.length > 0 ? { attachments: attachedItems } : {}),
            },
          ]);
        }
        setGroupDeliveryUnavailable(false);
        setPrompt('');
        attachPickedElement(null);
        setAttachments([]);
        setIsRoomSending(false);
      },
      (error: unknown) => {
        chatStreamingStore.set(false);
        setIsRoomSending(false);
        setGroupDeliveryUnavailable(true);
        toast.error(t('composer.room.sendFailed'), {
          description: t(roomSendFailureKey(error)),
          duration: 0,
          action: {
            label: t('action.retry'),
            onClick: () => sendToRoom(groupId, message, attachedItems),
          },
        });
        rendererLogger.error('Failed to send room message:', error);
      },
    );
  };

  const handleSteerSend = (steerText: string) => {
    if (steerTimerRef.current) {
      clearTimeout(steerTimerRef.current);
    }
    setRecentSteer(steerText);
    setPrompt('');
    void dispatchThroughConversation(steerText).catch(reportDirectDispatchFailure);
    steerTimerRef.current = setTimeout(() => {
      setRecentSteer(null);
      steerTimerRef.current = null;
    }, 3000);
  };

  const handleSend = () => {
    if (conversationMode) {
      if (conversationMode.disabled) return;
      const trimmed = prompt.trim();
      const currentAttachments = attachments;
      if (!trimmed && currentAttachments.length === 0 && !conversationMode.hasExternalAttachments) return;
      setMentionQuery(null);
      closeAllPopovers();
      void conversationMode.onSend({ text: trimmed, attachments: currentAttachments }).then((ok) => {
        if (ok) {
          setPrompt('');
          setAttachments([]);
        }
      });
      return;
    }

    if (isBusy) {
      const trimmed = prompt.trim();
      if (trimmed) {
        handleSteerSend(trimmed);
        return;
      }
      cancelActiveStream();
      onStop?.();
      return;
    }

    const trimmed = prompt.trim();
    if (
      liveTalkOpen &&
      shouldInterceptTypedVoiceStop({
        text: trimmed,
        voiceActive: true,
        hasAttachments: attachments.length > 0 || Boolean(pickedElement),
      })
    ) {
      setPrompt('');
      setLiveTalkOpen(false);
      return;
    }
    if (trimmed.startsWith('/')) {
      const firstSpace = trimmed.indexOf(' ');
      const cmdId = (firstSpace === -1 ? trimmed : trimmed.slice(0, firstSpace)).toLowerCase();
      const rawArgs = firstSpace === -1 ? '' : trimmed.slice(firstSpace + 1).trim();
      if (slashCandidates.some((c) => c.id === cmdId)) {
        const stage = resolveSlashStage(trimmed);
        if (stage.spec.required && !stage.args) {
          setSlashDismissed(false);
          toast.info(t('composer.slash.argsRequired', { command: cmdId }));
          return;
        }
        executeInlineSlashCommand(cmdId, rawArgs);
        return;
      }
    }
    const activeQuotes = $composerQuotes.get();
    if (!trimmed && !pickedElement && attachments.length === 0 && activeQuotes.length === 0) return;

    triggerHaptic('submit');
    if (shouldTriggerVibeHearts(trimmed)) {
      triggerVibeHeartsBurst(10);
    }

    const element = pickedElement;
    const currentAttachments = attachments;
    const plan = planComposerSend({
      groupId: targetSessionId ? null : activeGroupIdStore.get(),
      sessionId: targetSessionId || activeSessionIdStore.get(),
    });

    if (plan.target.kind === 'room') {
      sendToRoom(plan.target.groupId, trimmed, currentAttachments);
      return;
    }

    if (targetSessionId && activeSessionIdStore.get() !== targetSessionId) {
      activeSessionIdStore.set(targetSessionId);
    }

    setMentionQuery(null);
    closeAllPopovers();

    const targetSession = sessionsStore.get().find((s) => s.id === activeSessionId);
    const formattedQuotes = formatComposerQuotesForPrompt(activeQuotes);
    const quotePrefix = formattedQuotes
      ? `${formattedQuotes}\n\n`
      : targetSession?.sideContext && targetSession.messages.length === 0
        ? `[Context from "${targetSession.sideContext.sourceSessionTitle}"]\n> ${targetSession.sideContext.selectedText.split('\n').join('\n> ')}\n\n`
        : '';

    setIsAnnotationHoverOpen(false);
    const rawUserPayload = trimmed || (element ? 'Inspect and refactor attached element' : '');
    const mentionContextPreamble = buildMentionContextPreamble(rawUserPayload, {
      widgets: Object.values($desktopWidgets.get()).map((w) => ({
        id: w.id ?? w.title,
        title: w.title,
        template: w.template,
        report: w.report,
        widgetCode: w.widgetCode,
      })),
      sessions: sessionsStore.get().map((s) => ({
        id: s.id,
        title: s.title,
        messages: s.messages,
      })),
    });
    const toneDirective = buildResponseToneDirective($responseTonePreset.get());
    const routedPayload = formatHarnessPromptPrefix(activeExecutionHarness, rawUserPayload);
    // Clear-on-landing, like the room branch: the draft (text, attachments,
    // element, quotes) stays put until the send is accepted — or until a
    // failure that already appended the optimistic bubble. A pre-append
    // failure keeps everything for retry; a post-append failure drops the
    // draft instead of restoring text that would duplicate the bubble.
    const clearComposerAfterSend = () => {
      setPrompt((current) => (current.trim() === trimmed ? '' : current));
      clearSessionDraft(activeSessionId);
      // A sent prompt is now part of the ring; the next ArrowUp starts fresh
      // instead of stepping from a recall that no longer exists.
      resetPromptHistory(activeSessionId);
      attachPickedElement(null);
      setAttachments([]);
      clearComposerQuotes();
    };
    void dispatchThroughConversation(
      `${quotePrefix}${mentionContextPreamble}${toneDirective}${routedPayload}`,
      element
        ? {
            selector: element.selector,
            text: element.text,
            outerHtml: element.summary,
          }
        : undefined,
      currentAttachments.length > 0 ? currentAttachments : undefined,
    )
      .then(() => {
        clearComposerAfterSend();
      })
      .catch((error: unknown) => {
        chatStreamingStore.set(false);
        if (isDirectSendFailure(error) && error.bubbleAppended) {
          // The bubble is already in the transcript carrying its failed state
          // and retry affordance; dropping the draft is correct, restoring
          // the text would duplicate it on resend.
          clearComposerAfterSend();
        }
        toast.error(t('conversations.sendFailed'));
        rendererLogger.error(
          '[TwoLineComposer] Failed to dispatch prompt:',
          isDirectSendFailure(error) ? error.originalError : error,
        );
      });

    if (plan.deliverMentionsLocally) {
      deliverToMentionedAgents(trimmed, currentAttachments);
    }
  };

  const handleEnqueue = useCallback(() => {
    const trimmed = prompt.trim();
    if (trimmed.startsWith('/')) {
      const firstSpace = trimmed.indexOf(' ');
      const cmdId = (firstSpace === -1 ? trimmed : trimmed.slice(0, firstSpace)).toLowerCase();
      const rawArgs = firstSpace === -1 ? '' : trimmed.slice(firstSpace + 1).trim();
      if (slashCandidates.some((c) => c.id === cmdId)) {
        const stage = resolveSlashStage(trimmed);
        if (stage.spec.required && !stage.args) {
          setSlashDismissed(false);
          toast.info(t('composer.slash.argsRequired', { command: cmdId }));
          return;
        }
        executeInlineSlashCommand(cmdId, rawArgs);
        return;
      }
    }
    const activeQuotes = $composerQuotes.get();
    if (!trimmed && !pickedElement && attachments.length === 0 && activeQuotes.length === 0) return;

    triggerHaptic('submit');
    if (shouldTriggerVibeHearts(trimmed)) {
      triggerVibeHeartsBurst(10);
    }

    composerUndo.enqueuePrompt({
      text: trimmed,
      attachments: [
        ...(pickedElement
          ? [
              {
                id: pickedElement.selector,
                kind: 'element' as const,
                label: pickedElement.selector,
                refText: pickedElement.text,
              },
            ]
          : []),
        ...attachments.map((att) => ({
          id: att.id,
          kind: 'file' as const,
          label: att.name,
          refText: att.previewText ?? att.dataUrl ?? att.url ?? att.name,
        })),
      ],
    });

    setPrompt('');
    attachPickedElement(null);
    setAttachments([]);
  }, [composerUndo, pickedElement, attachments, prompt]);

  const handleInputChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const value = e.target.value;
    lastEscTimeRef.current = 0;
    const caret = e.target.selectionStart ?? value.length;
    recordDraftPoint(
      prompt,
      { start: prompt.length, end: prompt.length },
      { forceNew: value.length !== prompt.length + 1 },
    );
    composerUndo.recordDraftUndoPoint({ coalesce: true });
    setPrompt(value);
    if (groupDeliveryUnavailable) setGroupDeliveryUnavailable(false);

    setMentionQuery(findMentionQuery(value, caret));
    setMentionIndex(0);
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const clipboardFiles = extractClipboardFiles(e.clipboardData);

    if (clipboardFiles.length > 0) {
      e.preventDefault();
      ingestFiles(clipboardFiles, 'paste');
      return;
    }

    const pasted = e.clipboardData.getData('text/plain');
    // Terminal bracketed-paste leaks never enter the prompt verbatim.
    const sanitizedPaste = sanitizeComposerInput(pasted);
    if (sanitizedPaste !== pasted) {
      e.preventDefault();
      const textarea = textareaRef.current;
      const start = textarea?.selectionStart ?? prompt.length;
      const end = textarea?.selectionEnd ?? prompt.length;
      const nextValue = `${prompt.slice(0, start)}${sanitizedPaste}${prompt.slice(end)}`;
      setPrompt(nextValue);
      const caret = start + sanitizedPaste.length;
      requestAnimationFrame(() => {
        textarea?.focus();
        textarea?.setSelectionRange(caret, caret);
      });
      return;
    }
    const trimmedUrl = pasted.trim();
    const textarea = textareaRef.current;
    if (
      textarea &&
      textarea.selectionStart !== textarea.selectionEnd &&
      /^https?:\/\/\S+$/i.test(trimmedUrl)
    ) {
      e.preventDefault();
      const start = textarea.selectionStart;
      const end = textarea.selectionEnd;
      const selectedLabel = prompt.slice(start, end);
      const wrapped = `[${selectedLabel}](${trimmedUrl})`;
      const nextValue = `${prompt.slice(0, start)}${wrapped}${prompt.slice(end)}`;
      setPrompt(nextValue);
      const caret = start + wrapped.length;
      requestAnimationFrame(() => {
        textarea.focus();
        textarea.setSelectionRange(caret, caret);
      });
      return;
    }

    if (pasted && shouldConvertPasteToAttachment(pasted)) {
      e.preventDefault();
      void buildSmartPasteAttachment({
        text: pasted,
        workspacePath: activeWorkspace?.path,
      }).then(({ attachment, rawText, lineCount }) => {
        rawPasteMetaRef.current.set(attachment.id, { rawText, lineCount });
        setAttachments((prev) => [...prev, attachment]);
      });
    }
  };

  const acceptMention = (candidate: MentionCandidate) => {
    if (!mentionQuery) return;
    const before = prompt.slice(0, mentionQuery.start);
    const after = prompt.slice(mentionQuery.end);
    const insertion = `@${candidate.handle} `;
    const caret = (before + insertion).length;

    setPrompt(before + insertion + after);
    setMentionQuery(null);

    requestAnimationFrame(() => {
      textareaRef.current?.focus();
      textareaRef.current?.setSelectionRange(caret, caret);
    });
  };

  const slashCandidates = useMemo<readonly ComposerSlashCandidate[]>(
    () => [
      { id: '/deepresearch', argsHint: '[topic]', description: t('composer.webSearch.title') },
      { id: '/roundtable', argsHint: '[topic]', description: t('commandPalette.action.toggleSplitDesc') },
      { id: '/focus', description: t('island.mode.compact') },
      { id: '/split', description: t('commandPalette.action.toggleSplit') },
      { id: '/usage', description: t('blocoC.usage.title') },
      { id: '/connectors', argsHint: '[name]', description: t('composer.commandMenu.mcpTools') },
      { id: '/export', argsHint: '[json|md]', description: t('composer.commandMenu.exportZip') },
      { id: '/rewind', argsHint: '[turn]', description: t('rewind.openButton') },
      { id: '/tree', description: t('workspace.tree.title') },
      { id: '/plugins', description: t('marketplace.tab.plugins') },
      { id: '/new', description: t('composer.commandMenu.newSession') },
      { id: '/reset', description: t('composer.commandMenu.newSession') },
      { id: '/stop', description: t('composer.commandMenu.stopTurn') },
      { id: '/model', description: t('composer.commandMenu.model') },
      { id: '/branch', description: t('composer.commandMenu.branchSession') },
      { id: '/fork', description: t('composer.commandMenu.branchSession') },
      { id: '/title', argsHint: '[name]', description: t('composer.commandMenu.renameSession') },
      { id: '/yolo', description: t('composer.commandMenu.toggleYolo') },
      { id: '/resume', description: t('composer.commandMenu.switchSession') },
      { id: '/sessions', description: t('composer.commandMenu.switchSession') },
      { id: '/switch', description: t('composer.commandMenu.switchSession') },
      { id: '/help', description: t('composer.commandMenu.help') },
      { id: '/commands', description: t('composer.commandMenu.help') },
      { id: '/pet', description: t('composer.commandMenu.pet') },
      { id: '/compress', argsHint: '[topic]', description: t('composer.commandMenu.compress') },
      { id: '/compact', argsHint: '[topic]', description: t('composer.commandMenu.compress') },
      { id: '/btw', argsHint: '[question]', description: t('composer.commandMenu.btw') },
      ...installedSkillSlashCandidates,
    ],
    [t, installedSkillSlashCandidates],
  );

  const slashQuery = useMemo(() => {
    if (slashDismissed) return null;
    if (!prompt.startsWith('/')) return null;
    if (prompt.includes(' ') || prompt.includes('\n')) return null;
    return prompt.slice(1).toLowerCase();
  }, [prompt, slashDismissed]);

  const slashMatches = useMemo(() => {
    if (slashQuery === null) return [];
    return slashCandidates.filter(
      (cmd) =>
        cmd.id.slice(1).toLowerCase().includes(slashQuery) ||
        cmd.description.toLowerCase().includes(slashQuery),
    );
  }, [slashCandidates, slashQuery]);

  const isSlashOpen = slashQuery !== null && slashMatches.length > 0;

  const slashArgumentStage = useMemo(() => resolveSlashStage(prompt), [prompt]);

  const predictiveCorpus = useMemo(() => {
    const session = allSessionsForRecall.find((item) => item.id === activeSessionId);
    return (session?.messages ?? [])
      .filter((message) => message.role === 'user')
      .map((message) => message.content);
  }, [allSessionsForRecall, activeSessionId]);

  interface GhostSuggestion {
    readonly token: string;
    readonly replacement: string;
    readonly suffix: string;
    readonly predictive?: boolean;
  }

  const ghostSuggestion = useMemo<GhostSuggestion | null>(() => {
    const trimmed = prompt.trim();
    if (!trimmed || prompt.endsWith(' ')) return null;
    if (trimmed.startsWith('/')) {
      const match = slashCandidates.find(
        (cmd) => cmd.id.startsWith(trimmed) && cmd.id !== trimmed,
      );
      if (match) {
        return {
          token: trimmed,
          replacement: `${match.id} `,
          suffix: match.id.slice(trimmed.length),
        };
      }
    }
    const atMatch = /(?:^|\s)(@[\w./-]+)$/.exec(prompt);
    if (atMatch?.[1]) {
      const prefix = atMatch[1].slice(1).toLowerCase();
      const cand = mentionCandidates.find(
        (item) =>
          item.handle.toLowerCase().startsWith(prefix) &&
          item.handle.toLowerCase() !== prefix,
      );
      if (cand) {
        return {
          token: atMatch[1],
          replacement: `@${cand.handle} `,
          suffix: cand.handle.slice(prefix.length),
        };
      }
    }
    const predicted = predictCompletion({ prefix: prompt, corpus: predictiveCorpus });
    if (predicted && predicted.suggestion.startsWith(prompt) && predicted.suggestion.length > prompt.length) {
      return {
        token: prompt,
        replacement: predicted.suggestion,
        suffix: predicted.suggestion.slice(prompt.length),
        predictive: true,
      };
    }
    return null;
  }, [prompt, slashCandidates, mentionCandidates, predictiveCorpus]);

  const historyRecallMatch = useMemo(() => extractHistoryRecallQuery(prompt), [prompt]);
  const [remoteHistoryHits, setRemoteHistoryHits] = useState<readonly HistoryRecallHit[]>([]);

  useEffect(() => {
    const query = historyRecallMatch?.query ?? '';
    if (!query || query.length < 2 || !desktopBridge.isElectron) {
      setRemoteHistoryHits([]);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      void desktopBridge
        .sendIpc<readonly HistoryRecallHit[]>(IPC_CHANNELS.WORKSPACE_SEARCH_HISTORY, {
          query,
          limit: 6,
        })
        .then((hits) => {
          if (!cancelled && Array.isArray(hits)) {
            setRemoteHistoryHits(hits);
          }
        })
        .catch(() => {
          if (!cancelled) setRemoteHistoryHits([]);
        });
    }, 180);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [historyRecallMatch?.query]);

  const historyRecallHits = useMemo(() => {
    if (!historyRecallMatch) return [];
    const localHits = searchLocalSessionHistory(historyRecallMatch.query, allSessionsForRecall, 5);
    if (remoteHistoryHits.length === 0) return localHits;
    const seen = new Set<string>();
    const merged: HistoryRecallHit[] = [];
    for (const hit of [...remoteHistoryHits, ...localHits]) {
      const key = `${hit.sessionId}:${hit.messageId}`;
      if (seen.has(key)) continue;
      seen.add(key);
      merged.push(hit);
    }
    return merged.slice(0, 6);
  }, [historyRecallMatch, allSessionsForRecall, remoteHistoryHits]);
  const isHistoryRecallOpen = historyRecallMatch !== null && historyRecallHits.length > 0;

  useEffect(() => {
    setSlashIndex(0);
    if (!prompt.startsWith('/')) {
      setSlashDismissed(false);
    }
  }, [prompt]);

  const handleExportSession = useCallback(
    (formatArg?: string) => {
      const session = getActiveSession();
      const title = session?.title ?? t('chat.thread.fallbackTitle');
      const gatewayMessages =
        chatSessionIdStore.get() === activeSessionId ? chatMessagesStore.get() : [];
      const sourceMessages = gatewayMessages.length > 0 ? gatewayMessages : (session?.messages ?? []);
      const exportable: readonly ExportableMessage[] = sourceMessages.map((m) => {
        const wm = m as WorkspaceMessage;
        return {
          id: m.id,
          role: m.role,
          content: m.content,
          timestamp: m.timestamp,
          model: wm.tokenomics?.modelName,
          thinkingText: wm.thoughts,
        };
      });
      const format = (formatArg ?? '').trim().toLowerCase();
      if (format === 'json') {
        const payload = JSON.stringify({ sessionId: activeSessionId, title, messages: exportable }, null, 2);
        triggerFileDownload(`${slugifyFilename(title)}.json`, payload, 'application/json;charset=utf-8');
      } else {
        const markdown = formatSessionAsMarkdown(title, exportable);
        triggerFileDownload(`${slugifyFilename(title)}.md`, markdown, 'text/markdown;charset=utf-8');
      }
      toast.success(t('toast.success.sessionExported'));
    },
    [activeSessionId, t, toast],
  );

  const executeInlineSlashCommand = useCallback(
    (cmdId: string, rawArgs = '') => {
      const args = rawArgs.trim();
      setPrompt('');
      setSlashDismissed(false);
      if (cmdId === '/deepresearch') {
        if (args) {
          void dispatchThroughConversation(`/deepresearch ${args}`).catch(reportDirectDispatchFailure);
        } else {
          setPrompt('/deepresearch ');
        }
      } else if (cmdId === '/roundtable') {
        if (args) {
          const participants = openRoomId
            ? roomMembers.members.map((m) => ({
                name: m.displayName ?? m.sessionId,
              }))
            : [];
          const formatted = buildRoundtablePrompt(args, participants);
          if (formatted) {
            void dispatchThroughConversation(formatted).catch(reportDirectDispatchFailure);
          }
        } else {
          setPrompt('/roundtable ');
        }
      } else if (cmdId === '/focus') {
        toggleZenFocusMode();
      } else if (cmdId === '/split') {
        setSplitSession(splitSessionIdStore.get() ? null : activeSessionId);
      } else if (cmdId === '/usage') {
        openSettings('usage');
      } else if (cmdId === '/connectors') {
        setConnectorsFilter(args);
        setIsConnectorsOpen(true);
      } else if (cmdId === '/export') {
        handleExportSession(args);
      } else if (cmdId === '/tree') {
        setIsBranchTreeOpen(true);
      } else if (cmdId === '/plugins') {
        openSurface('plugin-kernel');
      } else if (cmdId === '/rewind') {
        if (typeof window !== 'undefined') {
          const parsedTurn = args ? Number.parseInt(args, 10) : Number.NaN;
          const detail =
            Number.isFinite(parsedTurn) && parsedTurn > 0
              ? { messageIndex: parsedTurn - 1 }
              : undefined;
          window.dispatchEvent(new CustomEvent('zavorth:open-rewind-picker', { detail }));
        }
      } else if (cmdId === '/new' || cmdId === '/reset') {
        void createNewSession(args || undefined).catch(reportDirectDispatchFailure);
      } else if (cmdId === '/stop') {
        cancelActiveStream();
        onStop?.();
      } else if (cmdId === '/model') {
        setIsModelOpen(true);
      } else if (cmdId === '/branch' || cmdId === '/fork') {
        void branchSession().catch(reportDirectDispatchFailure);
      } else if (cmdId === '/title') {
        if (args) {
          renameSession(activeSessionId, args);
        } else {
          setPrompt('/title ');
        }
      } else if (cmdId === '/yolo') {
        void updatePermissionMode(
          permissionModeStore.get() === 'Full Access' ? 'Workspace Auto' : 'Full Access',
        );
      } else if (cmdId === '/resume' || cmdId === '/sessions' || cmdId === '/switch') {
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('zavorth:open-session-switcher'));
        }
      } else if (cmdId === '/help' || cmdId === '/commands') {
        openSettings('shortcuts');
      } else if (cmdId === '/pet') {
        void desktopBridge.petOverlayOpen({}).catch(reportDirectDispatchFailure);
      } else if (cmdId === '/compress' || cmdId === '/compact') {
        if (args) {
          void dispatchThroughConversation(`/compress ${args}`).catch(reportDirectDispatchFailure);
        } else {
          setPrompt('/compress ');
        }
      } else if (cmdId === '/btw') {
        if (args) {
          void dispatchThroughConversation(`/btw ${args}`).catch(reportDirectDispatchFailure);
        } else {
          setPrompt('/btw ');
        }
      } else {
        const matchedSkill = installedSkillSlashCandidates.find((c) => c.id === cmdId && c.skillName);
        if (matchedSkill?.skillName) {
          setPrompt(formatSkillSlashInvocation(matchedSkill.skillName, args));
        }
      }
      requestAnimationFrame(() => textareaRef.current?.focus());
    },
    [activeSessionId, handleExportSession, installedSkillSlashCandidates],
  );

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    // IME composition owns Enter/Esc until the preedit commits — never
    // send, accept a completion or cancel a turn mid-composition.
    if (isImeComposing(e)) {
      return;
    }
    if (handleDraftUndoKeyDown(e)) {
      return;
    }
    if (isUndoShortcut(e) || isRedoShortcut(e)) {
      return;
    }

    if (e.key === 'Escape') {
      const hasOpenPopover =
        isCommandMenuOpen ||
        isModelOpen ||
        isPermissionOpen ||
        isConnectorsOpen ||
        isWorkspaceMenuOpen ||
        isEffortPanelOpen ||
        isMentionOpen;

      if (hasOpenPopover) {
        e.preventDefault();
        closeAllPopovers();
        setMentionQuery(null);
        lastEscTimeRef.current = 0;
        return;
      }

      // Esc stops the running turn (unless an approval is awaiting the
      // operator — that surface owns Esc then, see DecisionCard keys).
      if (isBusy && pendingApprovals.length === 0 && !activeServerRequest) {
        e.preventDefault();
        cancelActiveStream();
        onStop?.();
        lastEscTimeRef.current = 0;
        return;
      }

      if (prompt.trim() === '') {
        e.preventDefault();
        const now = Date.now();
        if (now - lastEscTimeRef.current <= 450) {
          lastEscTimeRef.current = 0;
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('zavorth:open-rewind-picker'));
          }
        } else {
          lastEscTimeRef.current = now;
        }
        return;
      }
    }

    if (isSlashOpen) {
      if (e.key === 'Escape') {
        e.preventDefault();
        setSlashDismissed(true);
        return;
      }
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSlashIndex((index) => (index + 1) % slashMatches.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSlashIndex((index) => (index - 1 + slashMatches.length) % slashMatches.length);
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        const chosen = slashMatches[slashIndex];
        if (!chosen) return;
        e.preventDefault();
        executeInlineSlashCommand(chosen.id);
        return;
      }
    }

    if (isMentionOpen) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setMentionIndex((index) => (index + 1) % mentionMatches.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setMentionIndex((index) => (index - 1 + mentionMatches.length) % mentionMatches.length);
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        const candidate = mentionMatches[mentionIndex];
        if (!candidate) return;
        e.preventDefault();
        acceptMention(candidate);
        return;
      }
    }

    // 1-Backspace atomic deletion for trailing @mention / /skill chip tokens
    if (e.key === 'Backspace') {
      const targetEl = e.currentTarget;
      const start = targetEl.selectionStart;
      const end = targetEl.selectionEnd;
      if (start === end && start > 0) {
        const beforeCaret = prompt.slice(0, start);
        const tokenMatch = /(^|\s)([@/][\w./:-]+)$/.exec(beforeCaret);
        if (tokenMatch && tokenMatch[2]) {
          e.preventDefault();
          const leadingSpace = tokenMatch[1] ?? '';
          const cutIndex = beforeCaret.length - tokenMatch[0].length + (leadingSpace ? 1 : 0);
          const nextPrompt = `${prompt.slice(0, cutIndex)}${prompt.slice(end)}`;
          setPrompt(nextPrompt);
          requestAnimationFrame(() => {
            targetEl.focus();
            targetEl.setSelectionRange(cutIndex, cutIndex);
          });
          return;
        }
      }
    }

    if (e.key === 'Tab' && ghostSuggestion && !isSlashOpen && !isMentionOpen) {
      e.preventDefault();
      const idx = prompt.lastIndexOf(ghostSuggestion.token);
      if (idx >= 0) {
        const nextPrompt =
          prompt.slice(0, idx) +
          ghostSuggestion.replacement +
          prompt.slice(idx + ghostSuggestion.token.length);
        const nextCaret = idx + ghostSuggestion.replacement.length;
        setPrompt(nextPrompt);
        setMentionQuery(null);
        if (ghostSuggestion.predictive) {
          learnCompletion(prompt.slice(0, idx), ghostSuggestion.replacement);
        }
        requestAnimationFrame(() => {
          textareaRef.current?.focus();
          textareaRef.current?.setSelectionRange(nextCaret, nextCaret);
        });
        return;
      }
    }

    // History navigation (ArrowUp/ArrowDown when not in mention mode)
    if (handleHistoryKeyDown(e)) {
      e.preventDefault();
      return;
    }

    // Ctrl+Enter or Cmd+Enter: enqueue cleanly into ComposerQueueTray
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      handleEnqueue();
      return;
    }

    // Enter without Shift: Send (or Steer if busy)
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
      return;
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    if (files.length === 0) return;
    if (conversationMode?.onFilesSelected) {
      conversationMode.onFilesSelected(files);
    } else {
      ingestFiles(files, 'upload');
    }
    e.target.value = '';
  };

  const hasSupportedDragPayload = (dt: DataTransfer): boolean =>
    dt.types.includes('Files') || dt.types.includes('text/plain') || dt.types.includes('text/uri-list');

  const handleDragEnter = (e: React.DragEvent<HTMLDivElement>) => {
    if (!hasSupportedDragPayload(e.dataTransfer)) return;
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current += 1;
    setIsDragOver(true);
    syncDragGhost(e);
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    if (!hasSupportedDragPayload(e.dataTransfer)) return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = 'copy';
    if (!isDragOver) setIsDragOver(true);
    syncDragGhost(e);
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    if (!hasSupportedDragPayload(e.dataTransfer)) return;
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setIsDragOver(false);
      destroyDragGhost();
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current = 0;
    setIsDragOver(false);
    destroyDragGhost();

    const files = Array.from(e.dataTransfer.files);
    if (files.length > 0) {
      ingestFiles(files, 'upload');
      return;
    }

    const droppedText =
      e.dataTransfer.getData('text/plain') || e.dataTransfer.getData('text/uri-list');
    if (!droppedText.trim()) return;

    if (shouldConvertPasteToAttachment(droppedText)) {
      void buildSmartPasteAttachment({
        text: droppedText,
        workspacePath: activeWorkspace?.path,
      }).then(({ attachment, rawText, lineCount }) => {
        rawPasteMetaRef.current.set(attachment.id, { rawText, lineCount });
        setAttachments((prev) => [...prev, attachment]);
      });
      return;
    }

    setPrompt((prev) => (prev.trim() ? `${prev}\n${droppedText.trim()}` : droppedText.trim()));
    requestAnimationFrame(() => textareaRef.current?.focus());
  };

  const handleSaveEdit = () => {
    if (!editingEntry) return;
    composerUndo.commitEdit(editingEntry.entryId, { text: prompt });
    setPrompt('');
  };

  const handleCancelEdit = () => {
    composerUndo.cancelEdit();
    setPrompt('');
  };

  useEffect(() => {
    return () => {
      if (steerTimerRef.current) {
        clearTimeout(steerTimerRef.current);
        steerTimerRef.current = null;
      }
      recognitionRef.current?.abort();
      recognitionRef.current = null;
    };
  }, []);

  const handleStopAndConfirmVoice = useCallback(() => {
    abortDictationRef.current = false;
    recognitionRef.current?.stop();
    setInterimTranscript('');
    setIsRecordingVoice(false);
  }, []);

  const handleCancelVoice = useCallback(() => {
    abortDictationRef.current = true;
    recognitionRef.current?.abort();
    setInterimTranscript('');
    setPrompt(preDictationPromptRef.current);
    setIsRecordingVoice(false);
  }, []);

  const handleToggleVoice = useCallback(() => {
    if (isRecordingVoice) {
      handleStopAndConfirmVoice();
      return;
    }

    if (typeof window === 'undefined') {
      toast.info(t('composer.voice.unsupported'));
      return;
    }

    const speechWindow = window as SpeechRecognitionWindow;
    const RecognitionCtor = speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition;

    if (!RecognitionCtor) {
      toast.info(t('composer.voice.unsupported'));
      return;
    }

    try {
      preDictationPromptRef.current = prompt;
      abortDictationRef.current = false;
      setInterimTranscript('');

      const recognition = new RecognitionCtor();
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = typeof navigator !== 'undefined' && navigator.language ? navigator.language : 'en';

      recognition.onresult = (event) => {
        if (abortDictationRef.current) return;
        const finalChunks: string[] = [];
        const interimChunks: string[] = [];
        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const result = event.results[i];
          if (!result) continue;
          const transcript = result[0]?.transcript.trim();
          if (!transcript) continue;
          if (result.isFinal) {
            finalChunks.push(transcript);
          } else {
            interimChunks.push(transcript);
          }
        }
        setInterimTranscript(interimChunks.join(' '));
        if (finalChunks.length > 0) {
          const addition = finalChunks.join(' ');
          setPrompt((prev) => {
            const trimmedEnd = prev.trimEnd();
            return trimmedEnd ? `${trimmedEnd} ${addition}` : addition;
          });
        }
      };

      recognition.onerror = (event) => {
        setInterimTranscript('');
        setIsRecordingVoice(false);
        recognitionRef.current = null;
        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          toast.error(t('toast.errors.microphonePermission'));
        } else if (event.error !== 'aborted') {
          toast.error(t('composer.voice.error'));
        }
      };

      recognition.onend = () => {
        setInterimTranscript('');
        setIsRecordingVoice(false);
        recognitionRef.current = null;
      };

      recognitionRef.current = recognition;
      setIsRecordingVoice(true);
      playVoiceWakeCue();
      recognition.start();
    } catch {
      setInterimTranscript('');
      setIsRecordingVoice(false);
      recognitionRef.current = null;
      toast.error(t('composer.voice.error'));
    }
  }, [handleStopAndConfirmVoice, isRecordingVoice, prompt, t, toast]);

  // Turn count & context projection metrics
  const activeSession = getActiveSession();
  const repoCwd = (activeSession?.cwd || activeWorkspace?.path || '').trim();
  const repoBranchSnapshot = repoCwd ? repoBranchesByCwd[repoCwd] : undefined;

  // The branch chip needs the current checkout; one listing per working
  // directory keeps the label honest without polling git on every render.
  useEffect(() => {
    if (repoCwd) void loadRepoBranches(repoCwd);
  }, [repoCwd]);
  const workspaceLabel =
    activeWorkspace?.name?.trim() ||
    activeWorkspace?.path?.split(/[\\/]/).filter(Boolean).pop() ||
    t('composer.defaultWorkspace');
  const turnsCount =
    cumulativeTokenomics?.turnsCount ??
    (activeSession?.messages ? Math.max(1, Math.ceil(activeSession.messages.length / 2)) : 0);
  const contextLimitTokens =
    contextProjections?.contextLimitTokens ??
    resolveModelPricingRates(selectedModel.id || selectedModel.name || 'default').contextWindowTokens;
  const contextUsedTokens =
    contextProjections?.usedTokens ?? activeTelemetry?.usage?.totalTokens ?? 0;
  const contextUsedPercent = Math.min(
    100,
    Math.max(
      0,
      Math.round(
        contextProjections?.usagePercentage ??
          (contextLimitTokens > 0 ? (contextUsedTokens / contextLimitTokens) * 100 : 0),
      ),
    ),
  );
  const isWebSearchActive = Boolean(activeSessionId && webSearchSessions[activeSessionId]);
  const toggleSessionWebSearch = useCallback(() => {
    if (!activeSessionId) return;
    setWebSearchSessions((prev) => {
      const next = { ...prev, [activeSessionId]: !prev[activeSessionId] };
      try {
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem('zavorth:session-web-search', JSON.stringify(next));
        }
      } catch (error) { rendererLogger.debug('ignore storage errors', error); }
      return next;
    });
  }, [activeSessionId]);

  const isBotSession = activeSession?.workspaceId === 'bots';
  const isLegacyGroup = activeSession?.workspaceId === 'group' && !openRoomId;
  const composerPlaceholder = conversationMode?.placeholder
    ? conversationMode.placeholder
    : isLegacyGroup
    ? t('room.legacy.notRouted')
    : isBotSession
      ? t('bots.chat.placeholder', { name: activeSession.workspaceName || t('bots.studio.defaultRole') })
      : isBusy
        ? t('composer.steer.hint')
        : activeSession?.workspaceId === 'group'
          ? t('bots.chat.groupPlaceholder', { title: activeSession.workspaceName ?? t('room.header.fallbackTitle') })
          : t('composer.placeholder');

  // Morph in place: Server Requests or RPC Approvals
  const pendingServerApproval = activeServerRequest?.kind === 'approval' ? activeServerRequest : null;
  const pendingRpcApproval = pendingApprovals[0];
  const isShowingRequestDock = Boolean(pendingServerApproval || pendingRpcApproval || activeServerRequest);
  const nonServerRpcCount = pendingApprovals.filter((a) => a.source !== 'server-request').length;
  const totalPendingQueueCount = allServerRequests.length + nonServerRpcCount;

  const wasShowingRequestDockRef = useRef(false);
  useEffect(() => {
    if (wasShowingRequestDockRef.current && !isShowingRequestDock) {
      requestAnimationFrame(() => {
        textareaRef.current?.focus();
      });
    }
    wasShowingRequestDockRef.current = isShowingRequestDock;
  }, [isShowingRequestDock]);

  const handleResolvePendingApproval = (
    decision: 'allow' | 'deny',
    correction?: string,
    scope?: 'once' | 'session' | 'duration' | 'always',
    answers?: readonly {
      readonly questionId: string;
      readonly selectedOptionIds: readonly string[];
      readonly writeInText?: string;
    }[],
  ) => {
    if (pendingServerApproval) {
      if (decision === 'allow' && scope && scope !== 'once' && activeSessionId) {
        grantConversationAllowance(
          activeSessionId,
          pendingServerApproval.toolName ?? pendingServerApproval.title ?? 'tool',
          scope,
        );
      }
      resolveApprovalServerRequest(pendingServerApproval.id, {
        choice: decision,
        ...(scope ? { scope } : {}),
        ...(correction ? { customResponse: correction } : {}),
        ...(answers ? { answers } : {}),
      });
      if (correction) {
        void dispatchThroughConversation(correction).catch(reportDirectDispatchFailure);
      }
      return;
    }
    if (pendingRpcApproval) {
      if (decision === 'allow' && scope && scope !== 'once' && activeSessionId) {
        grantConversationAllowance(
          activeSessionId,
          typeof pendingRpcApproval.toolName === 'string'
            ? pendingRpcApproval.toolName
            : String(pendingRpcApproval.title ?? 'tool'),
          scope,
        );
      }
      const approvalId = String(pendingRpcApproval.id ?? pendingRpcApproval.requestId ?? '');
      void resolveGatewayApproval(approvalId, decision === 'allow' ? 'approve' : 'reject', undefined, {
        ...(scope ? { scope } : {}),
        ...(correction ? { customResponse: correction } : {}),
        ...(answers ? { answers } : {}),
      });
      if (correction) {
        void dispatchThroughConversation(correction).catch(reportDirectDispatchFailure);
      }
    }
  };

  return (
    <div
      className={
        compact
          ? 'relative px-2.5 pb-2 pt-1.5 shrink-0 bg-[#141414] select-none'
          : 'relative px-5 pb-3 pt-1 shrink-0 bg-zv-canvas select-none'
      }
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {isDragOver && (
        <div
          data-testid="composer-drop-overlay"
          className="absolute inset-0 z-50 flex items-center justify-center bg-zv-canvas/70 backdrop-blur-md pointer-events-none animate-in fade-in duration-150"
        >
          <div className="flex items-center gap-3 px-4 py-2.5 rounded-2xl bg-zv-overlay/95 border border-zv-line-accent/50 shadow-zv-xl animate-in zoom-in-95 duration-200">
            <div className="size-8 rounded-xl bg-zv-accent-soft text-zv-accent flex items-center justify-center border border-zv-line-accent/30 animate-pulse shrink-0">
              <IconUpload size={16} stroke={1.8} />
            </div>
            <div className="flex flex-col">
              <span className="text-[12.5px] font-medium text-zv-primary leading-tight">
                {t('composer.dropzone.title')}
              </span>
              <span className="text-[10.5px] text-zv-muted leading-tight mt-0.5">
                {t('composer.dropzone.hint')}
              </span>
            </div>
          </div>
        </div>
      )}
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleFileChange}
        multiple
        className="hidden"
      />
      <CameraCaptureModal
        isOpen={cameraOpen}
        onCapture={(file) => ingestFiles([file], 'upload')}
        onFallbackUpload={() => fileInputRef.current?.click()}
        onClose={() => setCameraOpen(false)}
      />

      <div className="max-w-[768px] mx-auto w-full flex flex-col gap-1.5 relative">
        <VibeHeartField />
        {Boolean(openRoomId) && groupDeliveryUnavailable && (
          <div
            className="text-[11.5px] text-zv-warning px-1"
            data-testid="group-composer-unavailable"
          >
            {t('statusbar.state.unavailable')}
          </div>
        )}
        {/* Session-scoped prompt pills (empty composer) */}
        {suggestionPills.length > 0 && (
          <div
            data-testid="composer-suggestion-pills"
            className="flex flex-wrap items-center gap-1.5 px-1"
          >
            {suggestionPills.map((suggestion) => {
              const key = composerSuggestionKey(suggestion);
              return (
                <span
                  key={key}
                  className="inline-flex max-w-full items-center gap-1 rounded-full border border-zv-line/60 bg-zv-surface/80 px-2 py-0.5 text-[11px] text-zv-secondary"
                >
                  <button
                    type="button"
                    onClick={() => acceptSuggestionPill(suggestion)}
                    aria-label={t('composer.suggestions.accept')}
                    title={suggestion.text}
                    className="max-w-[280px] truncate hover:text-zv-primary transition-colors cursor-pointer"
                  >
                    {suggestion.text}
                  </button>
                  <button
                    type="button"
                    onClick={() => dismissSuggestionPill(suggestion)}
                    aria-label={t('composer.suggestions.dismiss')}
                    className="shrink-0 rounded p-0.5 text-zv-muted hover:text-zv-primary transition-colors cursor-pointer"
                  >
                    <IconX size={10} />
                  </button>
                </span>
              );
            })}
          </div>
        )}
        {/* Gateway Lifecycle Status Stack, Compaction Notice & Checkpoints */}
        <StatusStack groups={statusStackGroups} onDismissItem={dismissStatusStackItem} />
        <ContextCompactionNotice state={compactionNotice} />
        {checkpoints.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            {checkpoints.slice(-2).map((cp) => (
              <CheckpointBadge key={cp.id} checkpoint={cp} />
            ))}
          </div>
        )}
        {/* Status Stack above Queue Tray */}
        <ComposerStatusStack sessionId={activeSessionId} />

        {/* Composer Queue Tray (rendered above composer bar) */}
        <ComposerQueueTray
          scope={activeSessionId}
          isBusy={isBusy}
          onSteerEntry={(entry) => handleSteerSend(entry.text)}
          onSendEntryNow={(entry) => {
            composerUndo.cancelEntry(entry.id);
            void dispatchThroughConversation(entry.text).catch(reportDirectDispatchFailure);
          }}
          onBeginEdit={(entry) => composerUndo.beginEdit(entry.id)}
        />

        {/* Editing Queued Prompt Feedback Banner */}
        {editingEntry && (
          <div className="flex items-center justify-between px-3 py-1.5 rounded-lg bg-zv-raised border border-zv-line text-[11.5px] text-zv-primary animate-in fade-in duration-100">
            <span className="font-medium text-zv-primary">
              {t('composer.queue.editing')}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleSaveEdit}
                className="px-2 py-0.5 rounded text-[11px] font-medium bg-zv-primary text-zv-canvas hover:opacity-90 transition-opacity cursor-pointer"
              >
                {t('action.save')}
              </button>
              <button
                type="button"
                onClick={handleCancelEdit}
                className="px-2 py-0.5 rounded text-[11px] text-zv-secondary hover:text-zv-primary transition-colors cursor-pointer"
              >
                {t('action.cancel')}
              </button>
            </div>
          </div>
        )}

        {/* Recent Steer / Unsend Feedback Strip */}
        {recentSteer && (
          <div className="flex items-center justify-between px-3 py-1.5 rounded-lg bg-zv-overlay border border-zv-line text-[11px] text-zv-secondary animate-in fade-in duration-150">
            <div className="flex items-center gap-1.5 truncate">
              <IconBolt size={12} className="text-zv-primary shrink-0" />
              <span className="truncate">{recentSteer}</span>
            </div>
            <button
              type="button"
              onClick={() => {
                setPrompt(recentSteer);
                setRecentSteer(null);
              }}
              aria-label={t('composer.steer.unsend')}
              className="flex items-center gap-1 text-[10.5px] font-medium text-zv-primary hover:underline transition-colors cursor-pointer shrink-0 ml-2"
            >
              <IconArrowBackUp size={12} />
              <span>{t('composer.steer.unsend')}</span>
            </button>
          </div>
        )}

        {/* Session-Scoped Conversation Allowances Banner */}
        {activeSessionId && <ConversationAllowancesBanner sessionId={activeSessionId} />}

        {/* Morph in place: Active Server Request / Approval / Clarify / Sudo / Secret */}
        {!conversationMode && (pendingServerApproval || pendingRpcApproval) ? (
          <ApprovalDock
            id={pendingServerApproval?.id ?? String(pendingRpcApproval?.id ?? '')}
            title={pendingServerApproval?.title ?? String(pendingRpcApproval?.title ?? '')}
            description={pendingServerApproval?.description ?? String(pendingRpcApproval?.description ?? '')}
            command={pendingServerApproval?.command ?? (typeof pendingRpcApproval?.command === 'string' ? pendingRpcApproval.command : undefined)}
            toolName={pendingServerApproval?.toolName ?? (typeof pendingRpcApproval?.toolName === 'string' ? pendingRpcApproval.toolName : undefined)}
            riskLevel={pendingServerApproval?.riskLevel ?? 'medium'}
            scopeOptions={pendingServerApproval?.scopeOptions ?? (Array.isArray(pendingRpcApproval?.scopeOptions) ? (pendingRpcApproval.scopeOptions as ('once' | 'session' | 'duration' | 'always')[]) : undefined)}
            defaultScope={pendingServerApproval?.defaultScope ?? (typeof pendingRpcApproval?.defaultScope === 'string' ? (pendingRpcApproval.defaultScope as 'once' | 'session' | 'duration' | 'always') : undefined)}
            questions={pendingServerApproval?.questions ?? (Array.isArray(pendingRpcApproval?.questions) ? (pendingRpcApproval.questions as NonNullable<typeof pendingServerApproval>['questions']) : undefined)}
            allowDefer={pendingServerApproval?.allowDefer ?? Boolean(pendingRpcApproval?.allowDefer)}
            queuePosition={1}
            queueCount={totalPendingQueueCount}
            onAllow={(scope) => handleResolvePendingApproval('allow', undefined, scope)}
            onDeny={() => handleResolvePendingApproval('deny')}
            onDenyAndSteer={(correction) => handleResolvePendingApproval('deny', correction)}
            onSubmitAnswers={(answers) => handleResolvePendingApproval('allow', undefined, undefined, answers)}
          />
        ) : !conversationMode && activeServerRequest?.kind === 'clarify' ? (
          <ClarifyDock
            id={activeServerRequest.id}
            question={activeServerRequest.question}
            options={activeServerRequest.options}
            multiSelect={activeServerRequest.multiSelect}
            questions={activeServerRequest.questions}
            queuePosition={1}
            queueCount={totalPendingQueueCount}
            onSubmit={(answerOrAnswers) => {
              const targetSid = activeServerRequest.sessionId ?? activeSessionId;
              const normalizedQuestions =
                activeServerRequest.questions && activeServerRequest.questions.length > 0
                  ? activeServerRequest.questions
                  : [
                      {
                        id: 'clarify-q1',
                        question: activeServerRequest.question,
                        isMultiSelect: activeServerRequest.multiSelect,
                        options: activeServerRequest.options.map((opt) => ({ id: opt, label: opt })),
                        allowWriteIn: true,
                      },
                    ];
              const answersSummary = Array.isArray(answerOrAnswers) &&
                answerOrAnswers.length > 0 &&
                typeof answerOrAnswers[0] === 'object' &&
                answerOrAnswers[0] !== null &&
                'questionId' in answerOrAnswers[0]
                ? (answerOrAnswers as readonly {
                    readonly questionId: string;
                    readonly selectedOptionIds: readonly string[];
                    readonly writeInText?: string;
                  }[])
                : [
                    {
                      questionId: normalizedQuestions[0]?.id ?? 'clarify-q1',
                      selectedOptionIds: Array.isArray(answerOrAnswers)
                        ? (answerOrAnswers as readonly string[])
                        : typeof answerOrAnswers === 'string' &&
                            activeServerRequest.options.includes(answerOrAnswers)
                          ? [answerOrAnswers]
                          : [],
                      ...(typeof answerOrAnswers === 'string' &&
                      !activeServerRequest.options.includes(answerOrAnswers)
                        ? { writeInText: answerOrAnswers }
                        : {}),
                    },
                  ];
              resolveClarifyServerRequest(activeServerRequest.id, answerOrAnswers);
              if (targetSid) {
                appendMessageToSession(targetSid, {
                  id: `clarify-summary-${activeServerRequest.id}`,
                  role: 'assistant',
                  content: '',
                  timestamp: Date.now(),
                  approvalRequest: {
                    id: `clarify-summary-${activeServerRequest.id}`,
                    title: activeServerRequest.question || normalizedQuestions[0]?.question || t('approval.actionTitle'),
                    description: '',
                    commandOrDetails: '',
                    toolName: 'clarify',
                    riskLevel: 'low',
                    blastRadius: '',
                    status: 'approved',
                    questions: normalizedQuestions,
                    answers: answersSummary,
                  },
                });
              }
            }}
            onSkip={() => rejectServerRequest(activeServerRequest.id, 'User skipped clarify')}
          />
        ) : !conversationMode && (activeServerRequest?.kind === 'sudo' || activeServerRequest?.kind === 'secret') ? (
          <ValueRequestDock
            id={activeServerRequest.id}
            kind={activeServerRequest.kind}
            promptText={activeServerRequest.kind === 'secret' ? activeServerRequest.prompt : undefined}
            keyName={activeServerRequest.kind === 'secret' ? activeServerRequest.key : undefined}
            onSubmit={(val) => resolveValueServerRequest(activeServerRequest.id, val)}
            onCancel={() => rejectServerRequest(activeServerRequest.id, 'Cancelled by user')}
          />
        ) : (
          <>
            {!conversationMode && <ForgeProposalCardDock />}
            <div
              className={`zv-live-talk-shell ${
                liveTalkOpen
                  ? liveTalkPhase === 'speaking'
                    ? 'zv-live-talk-shell--active zv-live-talk-shell--speaking'
                    : 'zv-live-talk-shell--active zv-live-talk-shell--listening'
                  : ''
              }`}
            >
            {liveTalkOpen && (
              <>
                <div aria-hidden="true" className="zv-live-talk-aura zv-live-talk-aura--blue" />
                <div aria-hidden="true" className="zv-live-talk-aura zv-live-talk-aura--emerald" />
              </>
            )}
            <LiveTalkDockedCard
              active={liveTalkOpen}
              isAgentBusy={isBusy}
              onPhaseChange={setLiveTalkPhase}
              onSubmitTranscript={(transcript) => {
                void dispatchThroughConversation(transcript).catch(reportDirectDispatchFailure);
              }}
              onEnd={() => setLiveTalkOpen(false)}
              onBargeIn={() => {
                if (isBusy) {
                  cancelActiveStream();
                  onStop?.();
                }
              }}
            />
            {/* Unified Composer Card: Integrated Attachments & Fluid Annotation Pill */}
            <div
              data-testid="composer-card"
              className="zv-composer-shell relative bg-zv-canvas border border-zv-line/90 focus-within:border-zv-line-strong rounded-2xl shadow-[0_2px_10px_-2px_rgba(0,0,0,0.06)] transition-all duration-150 flex flex-col"
            >
              {quotes.length > 0 && (
                <div className="px-3 pt-2.5 pb-0.5 flex items-center">
                  <div
                    className="relative inline-flex items-center"
                    onMouseEnter={openAnnotationHover}
                    onMouseLeave={closeAnnotationHover}
                  >
                    <div
                      data-testid="composer-annotation-pill"
                      className="group inline-flex items-center gap-1.5 rounded-full bg-zv-hover/65 hover:bg-zv-hover px-2.5 py-1 text-[11.5px] font-medium text-zv-primary transition-colors duration-150 select-none cursor-default"
                    >
                      <IconMessageCircle size={12} className="text-zv-secondary shrink-0" />
                      <span>
                        {quotes.length === 1
                          ? `1 ${t('studio.doc.quote').toLowerCase()}`
                          : `${quotes.length} ${t('studio.doc.quote').toLowerCase()}s`}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          clearComposerQuotes();
                          setIsAnnotationHoverOpen(false);
                        }}
                        data-testid="composer-annotation-clear"
                        title={t('composer.removeAttachment')}
                        aria-label={t('composer.removeAttachment')}
                        className="ml-0.5 size-4 rounded-full bg-zv-primary text-zv-canvas flex items-center justify-center opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity duration-150 cursor-pointer"
                      >
                        <IconX size={10} />
                      </button>
                    </div>

                    {/* Sleek Hover Summary Popover above the pill (Codex reference) */}
                    {isAnnotationHoverOpen && (
                      <div
                        data-testid="composer-annotation-hover-card"
                        onMouseEnter={openAnnotationHover}
                        onMouseLeave={closeAnnotationHover}
                        className="absolute bottom-full left-0 mb-2 z-50 w-[320px] max-h-[260px] overflow-y-auto rounded-2xl border border-zv-line/80 bg-zv-surface/95 backdrop-blur-md p-3 shadow-zv-xl space-y-2.5 animate-in fade-in zoom-in-95 slide-in-from-bottom-1 duration-150"
                      >
                        {quotes.map((q, idx) => (
                          <div
                            key={q.id}
                            className={`space-y-1 ${idx > 0 ? 'pt-2.5 border-t border-zv-line/60' : ''}`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  focusComposerQuote(q.id);
                                }}
                                data-testid={`composer-annotation-jump-${idx + 1}`}
                                className="min-w-0 flex-1 space-y-0.5 text-left rounded-md -m-1 p-1 hover:bg-zv-hover/70 transition-colors cursor-pointer"
                              >
                                <div className="text-[11px] text-zv-muted">
                                  {`${idx + 1}. ${t('studio.doc.quote')}:`}
                                </div>
                                <div className="text-[12px] text-zv-primary leading-snug line-clamp-2">
                                  {q.text}
                                </div>
                              </button>
                              <div className="flex items-center gap-0.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setIsAnnotationHoverOpen(false);
                                    focusComposerQuote(q.id);
                                    setActiveEditingQuoteId(q.id);
                                  }}
                                  data-testid={`composer-annotation-edit-${idx + 1}`}
                                  title={t('bots.chat.edit')}
                                  aria-label={t('bots.chat.edit')}
                                  className="p-1 rounded-md text-zv-muted hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
                                >
                                  <IconPencil size={12} />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => removeComposerQuote(q.id)}
                                  data-testid={`composer-annotation-delete-${idx + 1}`}
                                  title={t('marketplace.action.delete')}
                                  aria-label={t('marketplace.action.delete')}
                                  className="p-1 rounded-md text-zv-muted hover:text-zv-danger hover:bg-zv-hover transition-colors cursor-pointer"
                                >
                                  <IconTrash size={12} />
                                </button>
                              </div>
                            </div>

                            {q.comment && (
                              <div className="pt-0.5 space-y-0.5">
                                <div className="text-[11px] text-zv-muted">
                                  {t('workspace.sideChat.quote')}:
                                </div>
                                <div className="text-[12px] text-zv-primary leading-snug">
                                  {q.comment}
                                </div>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {(pickedElement || draftUndoAttachments.length > 0 || contextChips.length > 0 || attachments.length > 0) && (
                <div className="px-2.5 pt-2 pb-1 flex flex-col gap-1.5 border-b border-zv-line/50">
                  {contextChips.length > 0 && (
                    <div
                      className="flex flex-wrap items-center gap-1.5"
                      data-testid="composer-context-chips"
                    >
                      {contextChips.map((chip) => (
                        <span
                          key={chip.handle}
                          data-testid="composer-context-chip"
                          className="inline-flex items-center gap-1.5 rounded-lg border border-zv-line bg-zv-canvas/80 px-2 py-0.5 text-[11px] font-medium text-zv-secondary"
                        >
                          {chip.kind === 'git' ? (
                            <IconGitBranch size={11} className="text-zv-muted shrink-0" />
                          ) : chip.kind === 'terminal' ? (
                            <IconTerminal2 size={11} className="text-zv-muted shrink-0" />
                          ) : (
                            <IconFileText size={11} className="text-zv-muted shrink-0" />
                          )}
                          <span className="font-mono text-zv-primary">@{chip.handle}</span>
                          <button
                            type="button"
                            onClick={() => handleRemoveContextChip(chip.handle)}
                            title={t('composer.removeAttachment')}
                            aria-label={t('composer.removeAttachment')}
                            className="p-0.5 text-zv-muted hover:text-zv-primary transition-colors cursor-pointer"
                          >
                            <IconX size={10} />
                          </button>
                        </span>
                      ))}
                      <span
                        className="text-[10px] font-mono text-zv-muted tabular-nums px-1"
                        data-testid="composer-context-estimate"
                      >
                        {t('composer.contextEstimate', { tokens: totalContextTokens })}
                      </span>
                    </div>
                  )}

                  {(pickedElement || draftUndoAttachments.some((a) => a.kind === 'element') || attachments.length > 0) && (
                    <div
                      className="flex items-center gap-1.5 overflow-x-auto pb-0.5 scrollbar-none"
                      data-testid="composer-attachments"
                    >
                      {pickedElement && (
                        <span
                          key={`el-${pickedElement.selector}`}
                          title={pickedElement.selector}
                          className="inline-flex items-center gap-2 px-2.5 py-1 rounded-lg bg-zv-canvas/80 border border-zv-line text-[11px] text-zv-primary shrink-0"
                        >
                          <IconCrosshair size={12} className="text-zv-secondary shrink-0" />
                          <span className="font-mono text-zv-primary text-[11px] font-medium">
                            {pickedElement.selector}
                          </span>
                          <span className="text-zv-muted text-[10.5px] truncate max-w-[240px]">
                            ({pickedElement.text})
                          </span>
                          <button
                            type="button"
                            data-testid="composer-picked-remove"
                            onClick={() => {
                              withDraftUndoPoint(() => {
                                setDraftUndoAttachments((prev) =>
                                  prev.filter((item) => item.kind !== 'element'),
                                );
                              });
                              lastAppliedPickedRef.current = null;
                              attachPickedElement(null);
                            }}
                            className="ml-1 p-0.5 text-zv-muted hover:text-zv-primary rounded cursor-pointer transition-colors"
                            title={t('composer.removeAttachment')}
                          >
                            <IconX size={11} />
                          </button>
                        </span>
                      )}
                      {attachments.map((att) => {
                        const previewSrc = att.dataUrl ?? att.url;
                        const pasteMeta = rawPasteMetaRef.current.get(att.id);
                        const isWebPageContext = att.kind === 'file' && Boolean(att.url);
                        const extBadge = (() => {
                          if (isWebPageContext) return 'WEB';
                          const match = att.name.match(/\.([a-zA-Z0-9]{1,4})$/);
                          if (match?.[1]) return match[1].toUpperCase();
                          if (att.kind === 'audio') return 'AUD';
                          if (att.kind === 'video') return 'VID';
                          return 'DOC';
                        })();

                        if (att.kind === 'image' && previewSrc) {
                          return (
                            <div
                              key={att.id}
                              data-testid="composer-attachment-item"
                              className="relative group size-8 rounded-lg overflow-hidden border border-zv-line bg-zv-canvas shrink-0"
                            >
                              <img
                                src={previewSrc}
                                alt={att.name}
                                className="size-full object-cover"
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  rawPasteMetaRef.current.delete(att.id);
                                  setAttachments((prev) => prev.filter((item) => item.id !== att.id));
                                }}
                                title={t('composer.removeAttachment')}
                                aria-label={t('composer.removeAttachment')}
                                className="absolute inset-0 bg-zv-canvas/75 text-zv-primary flex items-center justify-center opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity cursor-pointer"
                              >
                                <IconX size={12} />
                              </button>
                            </div>
                          );
                        }

                        return (
                          <span
                            key={att.id}
                            data-testid="composer-attachment-item"
                            title={att.filePath ?? att.name}
                            className="group h-8 max-w-[205px] px-2 rounded-lg bg-zv-canvas/85 border border-zv-line/80 hover:border-zv-line-strong transition-colors inline-flex items-center gap-1.5 shrink-0"
                          >
                            {isWebPageContext ? (
                              <IconWorld size={13.5} stroke={1.6} className="text-zv-accent shrink-0" />
                            ) : (
                              <IconFileText size={13.5} stroke={1.6} className="text-zv-muted shrink-0" />
                            )}

                            <span className="truncate text-[12px] font-medium text-zv-primary leading-none">
                              {att.name}
                            </span>

                            <span className="text-[9.5px] font-mono text-zv-muted uppercase shrink-0">
                              {extBadge}
                            </span>

                            {pasteMeta && (
                              <button
                                type="button"
                                data-testid="composer-attachment-inline-btn"
                                onClick={() => {
                                  setPrompt((prev) =>
                                    prev.trim().length > 0 ? `${prev}\n\n${pasteMeta.rawText}` : pasteMeta.rawText,
                                  );
                                  rawPasteMetaRef.current.delete(att.id);
                                  setAttachments((prev) => prev.filter((item) => item.id !== att.id));
                                  requestAnimationFrame(() => textareaRef.current?.focus());
                                }}
                                title={t('composer.pasteAsText')}
                                aria-label={t('composer.pasteAsText')}
                                className="p-0.5 rounded text-zv-muted hover:text-zv-primary transition-colors cursor-pointer shrink-0"
                              >
                                <IconArrowBackUp size={11} />
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => {
                                rawPasteMetaRef.current.delete(att.id);
                                setAttachments((prev) => prev.filter((item) => item.id !== att.id));
                              }}
                              title={t('composer.removeAttachment')}
                              aria-label={t('composer.removeAttachment')}
                              className="p-0.5 rounded text-zv-muted hover:text-zv-primary transition-colors cursor-pointer shrink-0"
                            >
                              <IconX size={11} />
                            </button>
                          </span>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* Inline / Slash Command Autocomplete Popover */}
              {isSlashOpen && (
                <div
                  role="listbox"
                  data-testid="composer-slash-autocomplete"
                  className="zv-popover-enter absolute bottom-full left-0 mb-2 z-50 w-[296px] max-w-full rounded-xl border border-zv-line/45 bg-zv-surface/95 backdrop-blur-xl p-1 shadow-zv-md flex flex-col gap-0.5"
                >
                  {slashMatches.map((cmd, idx) => {
                    const active = idx === slashIndex;
                    return (
                      <button
                        key={cmd.id}
                        type="button"
                        role="option"
                        aria-selected={active}
                        onMouseEnter={() => setSlashIndex(idx)}
                        onMouseDown={(e) => {
                          e.preventDefault();
                          executeInlineSlashCommand(cmd.id);
                        }}
                        className={`flex items-center justify-between gap-2.5 rounded-lg px-2 py-1 text-left text-[11.5px] transition-colors cursor-pointer ${
                          active
                            ? 'bg-zv-hover/85 text-zv-primary'
                            : 'text-zv-secondary hover:bg-zv-hover/50 hover:text-zv-primary'
                        }`}
                      >
                        <span className="flex items-center gap-1.5 font-mono text-[11.5px] shrink-0">
                          <span className="font-medium text-zv-primary">{cmd.id}</span>
                          {'argsHint' in cmd && cmd.argsHint && (
                            <span className="text-[10.5px] text-zv-muted/70">{cmd.argsHint}</span>
                          )}
                        </span>
                        <span className="text-[11px] text-zv-muted truncate">{cmd.description}</span>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Slash argument stage: the command is picked, show what it needs */}
              {slashArgumentStage.stage === 'arguments' &&
                slashCandidates.some((cmd) => cmd.id === slashArgumentStage.command) && (
                  <div
                    role="group"
                    data-testid="composer-slash-arguments"
                    aria-label={slashArgumentStage.command}
                    className="zv-popover-enter absolute bottom-full left-0 mb-2 z-50 w-[296px] max-w-full rounded-xl border border-zv-line/45 bg-zv-surface/95 backdrop-blur-xl p-1.5 shadow-zv-md flex flex-col gap-1"
                  >
                    <div className="flex items-center justify-between px-1 text-[11px]">
                      <span className="font-mono font-medium text-zv-primary">
                        {slashArgumentStage.command}
                      </span>
                      <span className="text-zv-muted">{slashArgumentStage.hint}</span>
                    </div>
                    {slashArgumentStage.options.length > 0 && (
                      <div className="flex flex-wrap gap-1 px-1">
                        {slashArgumentStage.options.map((option) => (
                          <button
                            key={option}
                            type="button"
                            onMouseDown={(event) => {
                              event.preventDefault();
                              setPrompt(`${withSlashArgument(prompt, option)} `);
                              requestAnimationFrame(() => {
                                const element = textareaRef.current;
                                if (!element) return;
                                element.focus();
                                const caret = element.value.length;
                                element.setSelectionRange(caret, caret);
                              });
                            }}
                            className="rounded-md border border-zv-line/70 px-1.5 py-0.5 font-mono text-[10.5px] text-zv-secondary hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer"
                          >
                            {option}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

              {/* Input Row: Either Reference Voice Dictation Mode OR Standard Text Composer Row */}
              {isRecordingVoice ? (
                <div className="px-2.5 py-2 flex flex-col gap-2">
                  {(prompt.trim() || interimTranscript) && (
                    <div className="px-1.5 text-[13.5px] leading-relaxed text-zv-primary max-h-28 overflow-y-auto custom-scrollbar">
                      <span>{prompt}</span>
                      {interimTranscript && (
                        <span className="italic text-zv-muted">
                          {prompt.trim() ? ` ${interimTranscript}` : interimTranscript}
                        </span>
                      )}
                    </div>
                  )}
                  <VoiceWaveformBar
                    active={isRecordingVoice}
                    onConfirm={handleStopAndConfirmVoice}
                    onCancel={handleCancelVoice}
                  />
                </div>
              ) : (
              <div className={compact ? 'px-2 py-1.5 flex items-center gap-1.5' : 'px-2.5 py-2 flex items-end gap-1.5'}>
              {/* Left: Plus (+) Attach / Command button */}
              <div className={compact ? 'relative shrink-0 flex items-center' : 'relative shrink-0 flex items-center mb-0.5'} ref={commandRef}>
                <button
                  type="button"
                  data-testid="composer-attach-trigger"
                  onClick={() => {
                    const nextState = !isCommandMenuOpen;
                    closeAllPopovers();
                    setIsCommandMenuOpen(nextState);
                  }}
                  className={`w-7 h-7 rounded-lg flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
                    isCommandMenuOpen
                      ? 'bg-zv-hover text-zv-primary'
                      : 'text-zv-muted hover:text-zv-primary hover:bg-zv-hover'
                  }`}
                  title={t('composer.attachHint')}
                  aria-label={t('composer.attachHint')}
                >
                  <IconPlus size={15} stroke={1.5} />
                </button>

                {isCommandMenuOpen && (
                  <div className="absolute bottom-full left-0 mb-2 z-50">
                    <CommandMenuPopover
                      webSearchEnabled={isWebSearchActive}
                      onToggleWebSearch={toggleSessionWebSearch}
                      onSelectCommand={(cmd) => {
                        setIsCommandMenuOpen(false);
                        if (cmd === 'file') fileInputRef.current?.click();
                        else if (cmd === '@') {
                          setPrompt((prev) => (prev.endsWith('@') ? prev : `${prev}@`));
                          textareaRef.current?.focus();
                        }
                        else if (cmd === '/') {
                          setPrompt('/');
                          textareaRef.current?.focus();
                        }
                        else if (cmd === '/permission') setIsPermissionOpen(true);
                        else if (cmd === '/model') setIsModelOpen(true);
                        else if (cmd === '/export') handleExportSession();
                        else if (cmd === '/preview-select') onTriggerPick?.();
                        else if (cmd === 'url') {
                          triggerHaptic('open');
                          setUrlDialogValue('');
                          setIsUrlDialogOpen(true);
                        }
                        else if (cmd === 'screenshot') void handleCaptureScreen();
                        else if (cmd === '/connectors') setIsConnectorsOpen(true);
                        else if (cmd === '/split') {
                          setSplitSession(splitSessionIdStore.get() ? null : activeSessionId);
                        }
                        else if (cmd === '/usage') openSettings('usage');
                        else if (cmd.startsWith('/')) setPrompt(`${cmd} `);
                      }}
                      onClose={() => setIsCommandMenuOpen(false)}
                    />
                  </div>
                )}
              </div>

              {/* Center: Auto-growing Textarea with crisp, balanced typography */}
              <ComposerSelectionToolbar
                textareaRef={textareaRef}
                value={prompt}
                onChange={setPrompt}
              />
              <textarea
                ref={textareaRef}
                rows={1}
                value={prompt}
                onChange={handleInputChange}
                onKeyDown={handleKeyDown}
                onPaste={handlePaste}
                placeholder={composerPlaceholder}
                className={
                  compact
                    ? 'flex-1 bg-transparent border-0 outline-none font-sans text-[12.5px] leading-[1.35] text-zv-primary placeholder:text-zv-muted/75 placeholder:truncate font-normal resize-none py-0.5 custom-scrollbar min-h-[20px] max-h-[120px]'
                    : 'flex-1 bg-transparent border-0 outline-none font-sans text-[14px] leading-[1.55] text-zv-primary placeholder:text-zv-muted/75 font-normal resize-none py-0.5 custom-scrollbar min-h-[24px]'
                }
                aria-autocomplete="list"
                aria-expanded={isMentionOpen}
                data-testid="composer-input"
              />

              {/* Right: Voice Mic & Fan + Dynamic Live Talk / Send / Stop Button */}
              <div className={compact ? 'flex items-center gap-1 shrink-0' : 'flex items-center gap-1.5 shrink-0 mb-0.5'}>
                <VoiceFanMenu
                  isRecording={isRecordingVoice}
                  voiceTitle={t('composer.voice')}
                  onToggleVoice={handleToggleVoice}
                />

                {isBusy && !prompt.trim() ? (
                  <button
                    type="button"
                    onClick={handleSend}
                    data-testid="composer-stop-btn"
                    className="w-7 h-7 rounded-full bg-zv-primary text-zv-canvas hover:opacity-85 active:scale-95 flex items-center justify-center transition-all duration-150 cursor-pointer shrink-0"
                    title={t('composer.stopStreaming')}
                    aria-label={t('composer.stopStreaming')}
                  >
                    <span className="block w-2.5 h-2.5 rounded-[3px] bg-current" aria-hidden="true" />
                  </button>
                ) : !prompt.trim() &&
                  !pickedElement &&
                  attachments.length === 0 &&
                  quotes.length === 0 &&
                  !conversationMode?.hasExternalAttachments ? (
                  <button
                    type="button"
                    onClick={() => setLiveTalkOpen((prev) => !prev)}
                    data-testid="composer-live-talk-btn"
                    aria-pressed={liveTalkOpen}
                    className={`w-7 h-7 rounded-full flex items-center justify-center transition-all duration-200 active:scale-95 cursor-pointer shrink-0 ${
                      liveTalkOpen
                        ? 'bg-zv-accent-solid text-zv-canvas shadow-xs'
                        : 'bg-zv-primary text-zv-canvas hover:opacity-90 shadow-xs'
                    }`}
                    title={t('composer.voice')}
                    aria-label={t('composer.voice')}
                  >
                    <IconWaveSine size={14} stroke={2} />
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={
                      conversationMode
                        ? Boolean(conversationMode.disabled) ||
                          (!prompt.trim() && attachments.length === 0 && !conversationMode.hasExternalAttachments)
                        : (!prompt.trim() && !pickedElement && attachments.length === 0 && quotes.length === 0) ||
                          isRoomSending ||
                          isLegacyGroup
                    }
                    onClick={handleSend}
                    data-testid="composer-send"
                    className={`w-7 h-7 rounded-full flex items-center justify-center transition-all duration-150 shrink-0 ${
                      (prompt.trim() ||
                        pickedElement ||
                        attachments.length > 0 ||
                        conversationMode?.hasExternalAttachments) &&
                      !isRoomSending &&
                      !conversationMode?.disabled
                        ? isBusy && !conversationMode
                          ? 'bg-zv-warning-solid text-zv-warning-contrast hover:opacity-90 active:scale-95 cursor-pointer'
                          : 'bg-zv-primary text-zv-canvas hover:opacity-90 active:scale-95 cursor-pointer'
                        : 'bg-zv-sunken/80 text-zv-disabled cursor-not-allowed'
                    }`}
                    title={
                      isRoomSending
                        ? t('composer.room.sending')
                        : isBusy
                          ? t('composer.queue.steer')
                          : t('composer.sendMessage')
                    }
                    aria-label={
                      isRoomSending
                        ? t('composer.room.sending')
                        : isBusy
                          ? t('composer.queue.steer')
                          : t('composer.sendMessage')
                    }
                    aria-busy={isRoomSending}
                  >
                    {isBusy && !conversationMode && prompt.trim() ? (
                      <IconBolt size={14} stroke={1.75} />
                    ) : (
                      <IconArrowUp size={14} stroke={2} />
                    )}
                    {conversationMode?.sendButtonSrLabel ? (
                      <span className="sr-only">{conversationMode.sendButtonSrLabel}</span>
                    ) : null}
                  </button>
                )}
              </div>
              </div>
              )}

              {isMentionOpen && (
                <MentionPopover
                  candidates={mentionMatches}
                  activeIndex={mentionIndex}
                  onSelect={acceptMention}
                  onHover={setMentionIndex}
                />
              )}

              {isBranchTreeOpen && (
                <SessionBranchTreePopover
                  sessions={allSessionsForRecall.map((s) => ({
                    id: s.id,
                    title: s.title || s.id,
                    parentSessionId: (s as { parentSessionId?: string | null }).parentSessionId ?? null,
                    messageCount: s.messages.length,
                  }))}
                  activeSessionId={activeSessionId}
                  onSelectSession={(sessionId) => {
                    activeSessionIdStore.set(sessionId);
                  }}
                  onClose={() => setIsBranchTreeOpen(false)}
                />
              )}

              <ComposerUrlDialog
                open={isUrlDialogOpen}
                value={urlDialogValue}
                onChange={setUrlDialogValue}
                onClose={() => setIsUrlDialogOpen(false)}
                onSubmit={attachUrlReference}
              />

              {isHistoryRecallOpen && historyRecallMatch && (
                <div
                  data-testid="composer-history-recall-popover"
                  role="listbox"
                  aria-label="Session history recall"
                  className="absolute bottom-full left-0 mb-2 w-[360px] rounded-xl border border-zv-line bg-zv-overlay shadow-zv-xl overflow-hidden z-50"
                >
                  <div className="px-2.5 py-1.5 border-b border-zv-line/60 text-[10px] font-mono uppercase tracking-wider text-zv-muted">
                    @history
                  </div>
                  {historyRecallHits.map((hit) => (
                    <button
                      key={`${hit.sessionId}:${hit.messageId}`}
                      type="button"
                      role="option"
                      aria-selected={false}
                      onMouseDown={(event) => {
                        event.preventDefault();
                        setPrompt((prev) => applyHistoryRecallHit(prev, historyRecallMatch, hit));
                        requestAnimationFrame(() => textareaRef.current?.focus());
                      }}
                      className="w-full flex flex-col gap-0.5 px-2.5 py-1.5 text-left hover:bg-zv-hover transition-colors cursor-pointer"
                    >
                      <span className="text-[11px] font-medium text-zv-primary truncate">
                        {hit.sessionTitle}
                      </span>
                      <span className="text-[10.5px] text-zv-muted truncate">
                        {hit.snippet}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Clean Reference-Style Footer Row: Workspace & Permission (left) · Model, Effort & Context Ring (right) */}
            {ghostSuggestion && !isSlashOpen && !isMentionOpen && (
              <div
                data-testid="composer-ghost-hint"
                className="px-2 pb-1 flex items-center gap-1.5 text-[11px] text-zv-muted/85 select-none"
              >
                <span className="font-mono text-zv-secondary">{ghostSuggestion.replacement.trim()}</span>
                <span className="rounded border border-zv-line px-1 py-0.2 text-[9.5px] font-mono">
                  Tab
                </span>
              </div>
            )}

            <div className={compact ? 'px-1 pt-1 flex items-center justify-between gap-1.5 flex-nowrap min-w-0 text-[11px] text-zv-muted select-none' : 'px-1.5 pt-1.5 flex items-center justify-between gap-2 flex-nowrap min-w-0 text-[11.5px] text-zv-muted select-none'}>
              {/* Left Controls: Workspace (hidden in compact IDE mode since Explorer owns it) + Permission Mode */}
              <div className="flex items-center gap-1 min-w-0">
                {!conversationMode && (compact || activeExecutionHarness !== 'native') && (
                  <button
                    type="button"
                    data-testid="composer-harness-switcher"
                    onClick={() => {
                      cycleExecutionHarness(activeExecutionHarness);
                    }}
                    className={`flex items-center gap-1 text-[11px] py-0.5 px-1.5 rounded-md transition-colors cursor-pointer select-none whitespace-nowrap shrink-0 ${
                      activeExecutionHarness === 'native'
                        ? 'text-zv-muted hover:text-zv-primary hover:bg-zv-hover/70'
                        : 'bg-zv-accent-soft text-zv-accent border border-zv-line-accent/50'
                    }`}
                    title={`Execution harness: ${activeHarnessOption.label}`}
                    aria-label={`Execution harness: ${activeHarnessOption.label}`}
                  >
                    <IconTerminal2 size={11.5} stroke={1.6} className="shrink-0" />
                    <span className="font-mono font-medium">{activeHarnessOption.shortLabel}</span>
                  </button>
                )}
                {!compact && !isBotSession && activeWorkspace && (
                  <div className="relative min-w-0 shrink" ref={workspaceMenuRef}>
                    <button
                      type="button"
                      onClick={() => {
                        const nextState = !isWorkspaceMenuOpen;
                        closeAllPopovers();
                        setIsWorkspaceMenuOpen(nextState);
                      }}
                      className="flex items-center gap-1 text-[11.5px] text-zv-secondary hover:text-zv-primary py-0.5 px-1.5 rounded-md hover:bg-zv-hover/70 transition-colors cursor-pointer select-none whitespace-nowrap max-w-full"
                      title={`${t('composer.projectHint')}: ${workspaceLabel}`}
                    >
                      <IconFolder size={12} stroke={1.5} className="text-zv-muted shrink-0" />
                      <span className="font-medium truncate max-w-[110px]">{workspaceLabel}</span>
                    </button>

                    {isWorkspaceMenuOpen && (
                      <div
                        className="absolute bottom-full left-0 mb-2 w-[260px] bg-zv-overlay border border-zv-line rounded-xl shadow-xl p-1.5 z-50 flex flex-col gap-0.5 text-[12px] select-none motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-95 motion-safe:duration-100"
                      >
                        <div className="px-2.5 py-1 text-[10px] font-medium text-zv-muted uppercase tracking-wider">
                          {t('composer.activeProject')}
                        </div>
                        {projects.map((p) => {
                          const isActive = p.id === activeWorkspace.id;
                          return (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() => {
                                void updateActiveWorkspace(p);
                                setIsWorkspaceMenuOpen(false);
                              }}
                              className={`flex items-center justify-between px-2.5 py-2 rounded-lg text-left transition-colors cursor-pointer ${
                                isActive
                                  ? 'bg-zv-raised text-zv-primary font-medium'
                                  : 'text-zv-secondary hover:bg-zv-hover hover:text-zv-primary'
                              }`}
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <IconFolder size={15} stroke={1.5} className={isActive ? 'text-zv-primary' : 'text-zv-muted'} />
                                <div className="flex flex-col min-w-0">
                                  <span className="truncate text-[12px] leading-tight">{p.name}</span>
                                  {p.path && (
                                    <span className="truncate text-[10px] text-zv-disabled font-mono leading-tight pt-0.5">
                                      {p.path}
                                    </span>
                                  )}
                                </div>
                              </div>
                              {isActive && <IconCheck size={13} stroke={1.75} className="text-zv-primary shrink-0 ml-2" />}
                            </button>
                          );
                        })}
                        <div className="border-t border-zv-line my-1" />
                        <button
                          type="button"
                          onClick={async () => {
                            setIsWorkspaceMenuOpen(false);
                            await promptOpenProjectFolder(t('sidebar.openProjectFolder'));
                          }}
                          className="flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-left text-zv-secondary hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer"
                        >
                          <IconFolderPlus size={15} stroke={1.5} className="text-zv-muted" />
                          <span className="text-[12px]">{t('composer.openAnotherFolder')}</span>
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {!compact && !isBotSession && repoCwd && repoBranchSnapshot?.ok && (
                  <div className="relative min-w-0 shrink" ref={branchSwitcherRef}>
                    <button
                      type="button"
                      data-testid="composer-branch-trigger"
                      onClick={() => {
                        const nextState = !isBranchSwitcherOpen;
                        closeAllPopovers();
                        setIsBranchSwitcherOpen(nextState);
                      }}
                      className="flex items-center gap-1 text-[11.5px] text-zv-secondary hover:text-zv-primary py-0.5 px-1.5 rounded-md hover:bg-zv-hover/70 transition-colors cursor-pointer select-none whitespace-nowrap max-w-full"
                      title={repoBranchSnapshot.currentBranch ?? t('chat.action.branch')}
                    >
                      <IconGitBranch size={12} stroke={1.5} className="text-zv-muted shrink-0" />
                      <span className="font-mono font-medium truncate max-w-[110px]">
                        {repoBranchSnapshot.currentBranch ?? t('chat.action.branch')}
                      </span>
                    </button>

                    {isBranchSwitcherOpen && (
                      <BranchSwitcherPopover
                        cwd={repoCwd}
                        onClose={() => setIsBranchSwitcherOpen(false)}
                      />
                    )}
                  </div>
                )}

                <div className="relative min-w-0 shrink" ref={permissionRef}>
                  <button
                    type="button"
                    onClick={() => {
                      const nextState = !isPermissionOpen;
                      closeAllPopovers();
                      setIsPermissionOpen(nextState);
                    }}
                    className="flex items-center gap-1 text-[11.5px] font-medium text-zv-secondary hover:text-zv-primary px-1.5 py-0.5 rounded-md hover:bg-zv-hover/70 transition-colors cursor-pointer whitespace-nowrap max-w-full"
                    title={`${t('composer.permissionHint')} (${mode})`}
                  >
                    <span className="truncate max-w-[116px]">{formatCompactModeLabel(mode, t)}</span>
                  </button>

                  {isPermissionOpen && (
                    <PermissionPopover
                      currentMode={mode}
                      onSelectMode={(m) => {
                        void updatePermissionMode(m);
                      }}
                      onClose={() => setIsPermissionOpen(false)}
                    />
                  )}
                </div>

                {isWebSearchActive && (
                  <button
                    type="button"
                    data-testid="composer-web-search-pill"
                    onClick={toggleSessionWebSearch}
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-zv-accent-soft text-zv-accent text-[10.5px] font-medium hover:opacity-85 transition-opacity cursor-pointer shrink-0"
                    title={t('composer.webSearch.title')}
                  >
                    <IconWorld size={11} />
                    <span>{t('composer.webSearch.active')}</span>
                  </button>
                )}

                {isConnectorsOpen && (
                  <div ref={connectorsRef} className="absolute bottom-full left-0 mb-2 z-50">
                    <ConnectorsPopover
                      initialFilter={connectorsFilter}
                      onClose={() => {
                        setIsConnectorsOpen(false);
                        setConnectorsFilter('');
                      }}
                    />
                  </div>
                )}
              </div>

              {/* Right Controls: Model · Effort · Context Ring */}
              <div className="flex items-center gap-1.5 shrink-0 ml-auto">
                <div className="relative shrink-0" ref={modelRef}>
                  <button
                    type="button"
                    onClick={() => {
                      const nextState = !isModelOpen;
                      closeAllPopovers();
                      setIsModelOpen(nextState);
                    }}
                    className="flex items-center gap-1 text-[11.5px] font-semibold text-zv-primary hover:bg-zv-hover/70 px-1.5 py-0.5 rounded-md transition-colors cursor-pointer max-w-full"
                    title={t('composer.modelHint')}
                  >
                    <span className="truncate max-w-[140px]">
                      {selectedModel.id.toLowerCase() === 'auto' ? t('common.auto') : selectedModel.name}
                    </span>
                  </button>

                  {isModelOpen && (
                    <div className="absolute bottom-full right-0 mb-2 z-50">
                      <ModelSelectorPopover
                        currentModelId={selectedModel.id}
                        currentEffort={effort}
                        onSelectModel={(m) => {
                          void updateSelectedModel(m);
                        }}
                        onSelectEffort={(eff) => {
                          void updateEffortLevel(eff);
                        }}
                        onClose={() => setIsModelOpen(false)}
                      />
                    </div>
                  )}
                </div>

                {resolveModelEffortProfile(selectedModel).supported && (
                  <div className="relative shrink-0" ref={effortPanelRef}>
                      <button
                        type="button"
                        onClick={() => {
                          const nextState = !isEffortPanelOpen;
                          closeAllPopovers();
                          setIsEffortPanelOpen(nextState);
                        }}
                        className={`inline-flex items-center gap-1 h-[26px] text-[12px] font-normal px-2 rounded-md transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.97] cursor-pointer shrink-0 ${
                          isEffortPanelOpen
                            ? 'bg-zv-overlay text-zv-primary'
                            : 'text-zv-secondary hover:bg-zv-hover/70 hover:text-zv-primary'
                        }`}
                        title={t('effort.selector.hint')}
                      >
                        <span>{formatEffortLabel(effort, t)}</span>
                        <IconChevronDown
                          size={11}
                          stroke={1.8}
                          className={`text-zv-muted transition-transform duration-150 ${
                            isEffortPanelOpen ? 'rotate-180' : ''
                          }`}
                        />
                      </button>

                    {isEffortPanelOpen && (
                      <EffortPopover
                        currentEffort={effort}
                        selectedModel={selectedModel}
                        onSelectEffort={(lvl) => {
                          void updateEffortLevel(lvl);
                          setIsEffortPanelOpen(false);
                        }}
                        onClose={() => setIsEffortPanelOpen(false)}
                      />
                    )}
                  </div>
                )}

                {/* Interactive Context Ring (click for live tokens & compact action) */}
                <div className="relative flex items-center justify-center pl-1 pr-0.5" ref={contextPopoverRef}>
                  <button
                    type="button"
                    data-testid="composer-context-ring"
                    onClick={() => {
                      const next = !isContextPopoverOpen;
                      closeAllPopovers();
                      setIsContextPopoverOpen(next);
                    }}
                    className="size-5 rounded-md flex items-center justify-center hover:bg-zv-hover/80 transition-colors cursor-pointer"
                    title={`${t('common.contextLabel')} ${contextUsedPercent}% · ${
                      turnsCount === 1
                        ? t('common.turnsSingle', { count: turnsCount })
                        : t('common.turnsCount', { count: turnsCount })
                    }${
                      activeTelemetry?.tokensPerSecond
                        ? ` · ${t('common.tokensPerSecond', { value: Math.round(activeTelemetry.tokensPerSecond) })}`
                        : ''
                    }`}
                    aria-label={`${t('common.contextLabel')} ${contextUsedPercent}%`}
                  >
                    <span
                      className="size-3.5 rounded-full shrink-0"
                      aria-hidden="true"
                      style={{
                        background: `conic-gradient(var(--zv-alias-accent-solid) ${contextUsedPercent * 3.6}deg, var(--zv-alias-border-strong) 0)`,
                        WebkitMaskImage: 'radial-gradient(circle, transparent 0 56%, #000 58%)',
                        maskImage: 'radial-gradient(circle, transparent 0 56%, #000 58%)',
                      }}
                    />
                  </button>

                  {isContextPopoverOpen && (
                    <div
                      data-testid="composer-context-popover"
                      role="dialog"
                      aria-label={t('composer.context.title')}
                      className="zv-popover-enter absolute bottom-full right-0 mb-2.5 w-[256px] bg-zv-overlay/95 backdrop-blur-xl border border-zv-line/70 rounded-2xl shadow-zv-xl p-3.5 z-[70] flex flex-col gap-3 text-left"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[12.5px] font-medium text-zv-primary tracking-tight">
                          {t('composer.context.title')}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10.5px] font-mono font-semibold tabular-nums ${
                            contextUsedPercent >= 90
                              ? 'bg-zv-danger-soft text-zv-danger'
                              : contextUsedPercent >= 75
                                ? 'bg-zv-warning-soft text-zv-warning'
                                : 'bg-zv-accent-soft text-zv-accent'
                          }`}
                        >
                          {contextUsedPercent}%
                        </span>
                      </div>

                      <progress
                        className="zv-context-meter"
                        value={contextUsedPercent}
                        max={100}
                        data-tone={
                          contextUsedPercent >= 90
                            ? 'critical'
                            : contextUsedPercent >= 75
                              ? 'warn'
                              : 'normal'
                        }
                        aria-hidden="true"
                      />

                      <div className="grid grid-cols-2 gap-2 text-[11px]">
                        <div
                          className="rounded-xl bg-zv-raised/65 border border-zv-line/40 px-2.5 py-2"
                          title={t('composer.context.usedOfLimit', {
                            used: contextUsedTokens.toLocaleString(),
                            limit: contextLimitTokens.toLocaleString(),
                            percent: contextUsedPercent,
                          })}
                        >
                          <div className="text-[10px] text-zv-muted">{t('chat.context.used')}</div>
                          <div className="mt-0.5 font-mono text-[11.5px] font-medium text-zv-primary tabular-nums">
                            {formatCompactTokens(contextUsedTokens)} / {formatCompactTokens(contextLimitTokens)}
                          </div>
                        </div>
                        <div className="rounded-xl bg-zv-raised/65 border border-zv-line/40 px-2.5 py-2">
                          <div className="text-[10px] text-zv-muted">{t('chat.context.messagesCount')}</div>
                          <div className="mt-0.5 font-mono text-[11.5px] font-medium text-zv-primary tabular-nums">
                            {turnsCount === 1
                              ? t('common.turnsSingle', { count: turnsCount })
                              : t('common.turnsCount', { count: turnsCount })}
                          </div>
                        </div>
                      </div>

                      {contextUsedTokens === 0 && (
                        <p className="text-[11px] text-zv-muted leading-relaxed">
                          {t('composer.context.emptyHint')}
                        </p>
                      )}

                      {(() => {
                        const priorModels = activeSessionId
                          ? tokenomicsHistory
                              .filter((item) => item.sessionId === activeSessionId)
                              .map((item) => item.model)
                          : [];
                        const drift = detectSessionContextDrift({
                          activeModel: selectedModel?.id || selectedModel?.name || '',
                          priorTurnModels: priorModels,
                        });
                        if (!drift.hasModelDrift) return null;
                        return (
                          <div
                            data-testid="composer-context-drift-notice"
                            className="rounded-xl border border-zv-warning/30 bg-zv-warning-soft/40 px-2.5 py-2 text-[11px] text-zv-primary leading-snug"
                          >
                            {t('chat.context.driftModelChanged')}
                          </div>
                        );
                      })()}

                      <button
                        type="button"
                        data-testid="composer-context-compact-btn"
                        disabled={!activeSessionId || isBusy}
                        onClick={() => {
                          setIsContextPopoverOpen(false);
                          void dispatchThroughConversation('/compact').catch(reportDirectDispatchFailure);
                        }}
                        className="h-8 w-full px-3 rounded-xl border border-zv-line/70 bg-zv-raised/80 hover:bg-zv-hover text-[11.5px] font-medium text-zv-primary flex items-center justify-center transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-default"
                      >
                        {t('composer.context.compactAction')}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
