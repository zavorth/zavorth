import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { useStore } from '@nanostores/react';
import {
  IconPlus,
  IconArrowUp,
  IconChevronDown,
  IconMicrophone,
  IconCrosshair,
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
} from '@tabler/icons-react';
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
  isStreamingStore,
  dispatchPromptToAgent,
  deliverPromptToBot,
  cancelActiveStream,
  botsStore,
  activeSessionIdStore,
  type PickedElement,
} from '../../../core/session/SessionBus';
import {
  buildMentionCandidates,
  filterMentionCandidates,
  findMentionQuery,
  resolveMentions,
  type MentionCandidate,
  type MentionQuery,
} from '../../../core/session/mentions';
import {
  defaultActionRegistry,
  parseReferenceToken,
  resolveReferences,
  type ParsedReferenceToken,
  type ReferenceCandidate,
  type ReferenceResolverPort,
} from '@zavorth/core';
import {
  activeGroupIdStore,
  approvalsStore,
  chatMessagesStore,
  chatSessionIdStore,
  chatStreamingStore,
  resolveGatewayApproval,
  sendRoomMessageToGateway,
} from '../../../core/gateway/GatewayStores';
import {
  formatSessionAsMarkdown,
  slugifyFilename,
  triggerFileDownload,
  type ExportableMessage,
} from '../../../core/session/sessionExportFormatter';
import type { WorkspaceMessage } from '../../../core/session/types';
import {
  activeServerRequestStore,
  resolveApprovalServerRequest,
  resolveClarifyServerRequest,
  resolveValueServerRequest,
  rejectServerRequest,
} from '../../../core/gateway/serverRequestsStore';
import {
  $activeReasoningTelemetry,
  $currentContextProjections,
  $sessionCumulativeSummary,
} from '../../../core/tokens/tokenomicsStore';
import {
  useComposerQueueUndo,
  isUndoShortcut,
  isRedoShortcut,
  type ComposerDraftSnapshot,
} from '../../../core/composer/useComposerQueueUndo';
import { planComposerSend } from '../../../core/gateway/roomSendPlan';
import { localeStore } from '../../../core/i18n/LocaleBus';
import { roomSendFailureKey } from '../../../core/gateway/roomSendFailure';
import { buildRoomMentionCandidates } from '../../../core/gateway/roomMentions';
import { useRoomMembers } from '../../../core/gateway/useRoomMembers';
import { sendConversationMessage } from '../../../core/conversation/DesktopConversationService';
import { selectedConversationStore } from '../../../core/conversation/ConversationStore';
import {
  canUndoTurnStore,
  checkpointsStore,
  compactionNoticeStore,
  dismissStatusStackItem,
  recordTurnSnapshot,
  statusStackGroupsStore,
  undoLastTurn,
} from '../../../core/shell/LayoutBus';
import { systemInfoStore } from '../../../core/settings/SettingsBus';
import { desktopBridge } from '../../../core/bridge/DesktopBridge';
import { calculateUsageRatio, tokenBreakdownStore } from '../../../core/tokens/TokenMeter';
import { registerComposerFileAttachmentConsumer } from '../../../core/composer/ComposerFileAttachments';
import {
  IPC_CHANNELS,
  type DevServerCandidate,
  type FileTreeNode,
  type NativePickedFile,
} from '../../../../electron/bridge/IpcContracts.js';
import { CommandMenuPopover } from './CommandMenuPopover';
import { ModelSelectorPopover } from './ModelSelectorPopover';
import { PermissionPopover } from './PermissionPopover';
import { ConnectorsPopover } from './ConnectorsPopover';
import { MentionPopover } from './MentionPopover';
import { ProviderIcon } from './ProviderIcons';
import { ComposerQueueTray } from './ComposerQueueTray';
import { ComposerStatusStack } from './ComposerStatusStack';
import { ApprovalDock, ValueRequestDock } from './ApprovalDock';
import { ClarifyDock } from './ClarifyDock';
import {
  CheckpointBadge,
  ContextCompactionNotice,
  EffortPanel,
  GlyphSpinner,
  StatusStack,
  normalizeEffortAlias,
  triggerHaptic,
  useKeybinding,
  useToast,
  useTranslator,
  type ChatAttachment,
  type ChatAttachmentKind,
  type MessageKey,
} from '@zavorth/ui';
import { usePromptHistory } from './usePromptHistory';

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

export interface ComposerProps {
  readonly isRunning?: boolean;
  readonly onStop?: () => void;
  readonly initialPrompt?: string;
  readonly onTriggerPick?: () => void;
}

const MAX_DIRECT_PASTE_BYTES = 65_536;
const MAX_INLINE_DATA_URL_BYTES = 20 * 1024 * 1024;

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
    } catch {
      // Fallback to binary dataUrl read below
    }
  }

  if (file.size <= MAX_INLINE_DATA_URL_BYTES) {
    try {
      dataUrl = await readBlobAsDataUrl(file);
    } catch {
      // Keep metadata-only attachment if FileReader fails in restricted environment
    }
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

type ComposerDraft = ComposerDraftSnapshot<ChatAttachment, PickedElement>;

export const TwoLineComposer: React.FC<ComposerProps> = ({
  isRunning = false,
  onStop,
  initialPrompt = '',
  onTriggerPick,
}) => {
  const t = useTranslator();
  const toast = useToast();
  const [prompt, setPrompt] = useState(initialPrompt);
  const [attachments, setAttachments] = useState<readonly ChatAttachment[]>([]);
  const [recentSteer, setRecentSteer] = useState<string | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);

  const selectedModel = useStore(selectedModelStore);
  const effort = useStore(effortLevelStore);
  const mode = useStore(permissionModeStore);
  const pickedElement = useStore(pickedElementStore);
  const activeWorkspace = useStore(activeWorkspaceStore);
  const projects = useStore(projectsStore);
  const isStreaming = useStore(isStreamingStore);
  const gatewayIsStreaming = useStore(chatStreamingStore);
  const bots = useStore(botsStore);
  const openRoomId = useStore(activeGroupIdStore);
  const activeSessionId = useStore(activeSessionIdStore);
  const groupMessages = useStore(chatMessagesStore);
  const roomMembers = useRoomMembers(openRoomId);
  const isGroupSession = openRoomId !== null;

  const activeServerRequest = useStore(activeServerRequestStore);
  const pendingApprovals = useStore(approvalsStore);
  const activeTelemetry = useStore($activeReasoningTelemetry);
  const contextProjections = useStore($currentContextProjections);
  const cumulativeTokenomics = useStore($sessionCumulativeSummary);
  const tokenBreakdown = useStore(tokenBreakdownStore);
  const statusStackGroups = useStore(statusStackGroupsStore);
  const compactionNotice = useStore(compactionNoticeStore);
  const checkpoints = useStore(checkpointsStore);
  const canUndoTurn = useStore(canUndoTurnStore);

  const [isRoomSending, setIsRoomSending] = useState(false);
  const [groupDeliveryUnavailable, setGroupDeliveryUnavailable] = useState(false);
  const [isCommandMenuOpen, setIsCommandMenuOpen] = useState(false);
  const [isModelOpen, setIsModelOpen] = useState(false);
  const [isPermissionOpen, setIsPermissionOpen] = useState(false);
  const [isConnectorsOpen, setIsConnectorsOpen] = useState(false);
  const [isWorkspaceMenuOpen, setIsWorkspaceMenuOpen] = useState(false);
  const [isEffortPanelOpen, setIsEffortPanelOpen] = useState(false);
  const [isRecordingVoice, setIsRecordingVoice] = useState(false);

  const commandRef = useRef<HTMLDivElement>(null);
  const modelRef = useRef<HTMLDivElement>(null);
  const permissionRef = useRef<HTMLDivElement>(null);
  const connectorsRef = useRef<HTMLDivElement>(null);
  const workspaceMenuRef = useRef<HTMLDivElement>(null);
  const effortPanelRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const lastEscTimeRef = useRef<number>(0);
  const steerTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const composerFileAttachmentHandlerRef = useRef<(files: readonly NativePickedFile[]) => boolean>(
    () => false,
  );
  const isComposingRef = useRef(false);
  const lastKnownSelectionRef = useRef({ start: 0, end: 0 });
  const committedDraftSnapshotRef = useRef<ComposerDraft>({
    text: initialPrompt,
    caret: initialPrompt.length,
    attachments: [],
    pickedElement,
  });
  const previousPickedElementRef = useRef(pickedElement);
  const appliedPickedElementRef = useRef<PickedElement | null | undefined>(undefined);

  const isBusy = isGroupSession ? gatewayIsStreaming : isStreaming || isRunning;

  useEffect(() => {
    setGroupDeliveryUnavailable(false);
    setIsCommandMenuOpen(false);
    setIsModelOpen(false);
    setIsPermissionOpen(false);
    setIsConnectorsOpen(false);
    setIsWorkspaceMenuOpen(false);
    setIsEffortPanelOpen(false);
  }, [openRoomId]);

  // Composer queue and draft undo integration
  const composerUndo = useComposerQueueUndo({
    sessionKey: activeSessionId,
    isBusy,
    isOnline: true,
    onDispatchQueuedEntry: async (entry) => {
      await dispatchPromptToAgent(entry.text);
      return true;
    },
    getDraftSnapshot: (): ComposerDraft => ({
      text: prompt,
      caret: textareaRef.current?.selectionStart ?? prompt.length,
      attachments,
      pickedElement,
    }),
    applyDraftSnapshot: (snapshot: ComposerDraft) => {
      const nextPickedElement = snapshot.pickedElement ?? null;
      appliedPickedElementRef.current = nextPickedElement;
      setPrompt(snapshot.text);
      setAttachments(snapshot.attachments ?? []);
      if (pickedElementStore.get() !== nextPickedElement) {
        attachPickedElement(nextPickedElement);
      }
      requestAnimationFrame(() => {
        if (textareaRef.current) {
          textareaRef.current.selectionStart = snapshot.caret;
          textareaRef.current.selectionEnd = snapshot.caret;
        }
      });
    },
    editorRef: textareaRef,
  });

  useEffect(() => {
    if (previousPickedElementRef.current === pickedElement) return;
    previousPickedElementRef.current = pickedElement;
    if (appliedPickedElementRef.current === pickedElement) {
      appliedPickedElementRef.current = undefined;
      return;
    }
    appliedPickedElementRef.current = undefined;
    composerUndo.recordDraftUndoPoint(
      { coalesce: false },
      committedDraftSnapshotRef.current,
    );
  }, [pickedElement, composerUndo]);

  useEffect(() => {
    committedDraftSnapshotRef.current = {
      text: prompt,
      caret: lastKnownSelectionRef.current.start,
      attachments,
      pickedElement,
    };
  }, [prompt, attachments, pickedElement]);

  // When edit begins on a queued entry, populate composer draft
  const editingEntry = composerUndo.queueState.editingEntry;
  useEffect(() => {
    if (editingEntry) {
      setPrompt(editingEntry.originalText);
      textareaRef.current?.focus();
    }
  }, [editingEntry]);

  const { handleHistoryKeyDown } = usePromptHistory({ prompt, setPrompt, textareaRef });

  // Mention autocomplete
  const [mentionQuery, setMentionQuery] = useState<MentionQuery | null>(null);
  const [mentionIndex, setMentionIndex] = useState(0);
  const mentionCandidates = useMemo(
    () =>
      openRoomId
        ? buildRoomMentionCandidates(roomMembers.members, (sessionId) => {
            const member = roomMembers.members.find(
              (item) => item.sessionId === sessionId,
            );
            return member?.displayName ?? t('room.member.unnamed');
          })
        : buildMentionCandidates(bots ?? []),
    [openRoomId, roomMembers.members, bots, t],
  );
  const mentionRouteCandidates = useMemo(
    () =>
      mentionCandidates.map((candidate) => ({
        sessionId: candidate.id,
        agentId: candidate.id,
        name: candidate.name,
        role: candidate.role,
      })),
    [mentionCandidates],
  );
  const mentionMatches = useMemo(
    () => (mentionQuery ? filterMentionCandidates(mentionCandidates, mentionQuery.text) : []),
    [mentionCandidates, mentionQuery],
  );
  const isMentionOpen = mentionQuery !== null && mentionMatches.length > 0;
  const [activeRefToken, setActiveRefToken] = useState<ParsedReferenceToken | null>(null);
  const [refCandidates, setRefCandidates] = useState<readonly ReferenceCandidate[]>([]);
  const [refNotFound, setRefNotFound] = useState(false);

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
    if (initialPrompt) {
      setPrompt(initialPrompt);
    }
  }, [initialPrompt]);

  // Auto-grow textarea height up to 180px
  useEffect(() => {
    if (textareaRef.current instanceof HTMLTextAreaElement) {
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
      if (connectorsRef.current && !connectorsRef.current.contains(target)) setIsConnectorsOpen(false);
      if (workspaceMenuRef.current && !workspaceMenuRef.current.contains(target)) setIsWorkspaceMenuOpen(false);
      if (effortPanelRef.current && !effortPanelRef.current.contains(target)) setIsEffortPanelOpen(false);
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const closeAllPopovers = () => {
    setIsCommandMenuOpen(false);
    setIsModelOpen(false);
    setIsPermissionOpen(false);
    setIsConnectorsOpen(false);
    setIsWorkspaceMenuOpen(false);
    setIsEffortPanelOpen(false);
  };

  const refResolverPort = useMemo<ReferenceResolverPort>(() => {
    const flattenFiles = (
      nodes: readonly FileTreeNode[],
      acc: ReferenceCandidate[] = [],
    ): ReferenceCandidate[] => {
      for (const node of nodes) {
        if (!node.isDirectory) {
          acc.push({
            kind: 'file',
            id: node.relativePath,
            label: node.name,
            insertText: `@${node.relativePath} `,
            detail: node.relativePath,
          });
        } else if (node.children) {
          flattenFiles(node.children, acc);
        }
      }
      return acc;
    };

    return {
      async searchFiles(query) {
        try {
          const nodes = await desktopBridge.sendIpc<readonly FileTreeNode[]>(
            IPC_CHANNELS.WORKSPACE_READ_TREE,
            { workspacePath: activeWorkspace.path, maxDepth: 2 },
          );
          const all = Array.isArray(nodes) ? flattenFiles(nodes) : [];
          return all
            .filter((item) => item.label.toLowerCase().includes(query.toLowerCase()))
            .slice(0, 8);
        } catch {
          return [];
        }
      },
      async searchPaths(query) {
        try {
          const nodes = await desktopBridge.sendIpc<readonly FileTreeNode[]>(
            IPC_CHANNELS.WORKSPACE_READ_TREE,
            { workspacePath: activeWorkspace.path, maxDepth: 2 },
          );
          const directories = Array.isArray(nodes)
            ? nodes
                .filter(
                  (node) =>
                    node.isDirectory &&
                    node.relativePath.toLowerCase().includes(query.toLowerCase()),
                )
                .map((node): ReferenceCandidate => ({
                  kind: 'path',
                  id: node.relativePath,
                  label: node.relativePath,
                  insertText: `#${node.relativePath} `,
                }))
            : [];
          return directories.slice(0, 8);
        } catch {
          return [];
        }
      },
      async listCommands(query) {
        const lower = query.toLowerCase();
        return defaultActionRegistry
          .list()
          .filter(
            (action) =>
              action.id.toLowerCase().includes(lower) ||
              (action.label?.toLowerCase().includes(lower) ?? false),
          )
          .slice(0, 8)
          .map((action): ReferenceCandidate => ({
            kind: 'command',
            id: action.id,
            label: `/${action.id}`,
            insertText: `/${action.id} `,
            detail: action.label,
          }));
      },
      async searchUrls(query) {
        try {
          const servers = await desktopBridge.sendIpc<readonly DevServerCandidate[]>(
            IPC_CHANNELS.DEVSERVER_LIST,
          );
          const lower = query.toLowerCase();
          return (Array.isArray(servers) ? servers : [])
            .filter((server) => server.url.toLowerCase().includes(lower))
            .map((server): ReferenceCandidate => ({
              kind: 'url',
              id: server.url,
              label: server.url,
              insertText: `${server.url} `,
            }));
        } catch {
          return [];
        }
      },
    };
  }, [activeWorkspace.path]);

  useEffect(() => {
    if (!activeRefToken) {
      setRefCandidates([]);
      setRefNotFound(false);
      return;
    }
    let cancelled = false;
    void resolveReferences(refResolverPort, activeRefToken.trigger, activeRefToken.query).then(
      (result) => {
        if (cancelled) return;
        setRefCandidates(result.items);
        setRefNotFound(result.notFound);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [activeRefToken, refResolverPort]);

  const applyReferenceCandidate = (candidate: ReferenceCandidate): void => {
    if (!activeRefToken) return;
    composerUndo.recordDraftUndoPoint();
    const before = prompt.slice(0, activeRefToken.startIndex);
    const after = prompt.slice(activeRefToken.endIndex);
    setPrompt(before + candidate.insertText + after);
    setActiveRefToken(null);
    textareaRef.current?.focus();
  };

  useKeybinding({
    'composer.focus': () => {
      textareaRef.current?.focus();
    },
    'composer.modelPicker': () => {
      if (isGroupSession) return;
      closeAllPopovers();
      setIsModelOpen((previous) => !previous);
    },
  });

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
          isEffortPanelOpen ||
          isMentionOpen;

        if (hasOpenPopover) {
          closeAllPopovers();
          setMentionQuery(null);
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
    isMentionOpen,
    prompt,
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

  const appendNativeFilesToDraft = useCallback(
    (files: readonly NativePickedFile[]): boolean => {
      if (files.length === 0) return false;
      composerUndo.recordDraftUndoPoint();
      const nextAttachments: readonly ChatAttachment[] = files.map((file, index) => ({
        id: `file-${Date.now()}-${index}-${file.name}`,
        name: file.name,
        kind: 'file',
        mimeType: EXTENSION_MIME_FALLBACKS[getFileExtension(file.name)] ?? 'application/octet-stream',
        filePath: file.path,
        origin: 'upload',
      }));
      setAttachments((previous) => [...previous, ...nextAttachments]);
      const names = files.map((file) => file.name).join(', ');
      setPrompt((previous) => `${previous.trim()} @${names} `.trimStart());
      return true;
    },
    [composerUndo],
  );

  composerFileAttachmentHandlerRef.current = appendNativeFilesToDraft;
  useEffect(
    () =>
      registerComposerFileAttachmentConsumer({
        sessionId: activeSessionId,
        attach: (files) => composerFileAttachmentHandlerRef.current(files),
      }),
    [activeSessionId],
  );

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
        console.error('Failed to deliver mention:', error);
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

    void sendRoomMessageToGateway(
      groupId,
      message,
      attachedItems && attachedItems.length > 0 ? attachedItems : undefined,
    )
      .then(() => {
        resetSubmittedComposer();
        setGroupDeliveryUnavailable(false);
        setIsRoomSending(false);
        triggerHaptic('submit');
        recordTurnSnapshot({
          turnId: `turn-${Date.now()}`,
          prompt: message,
          timestamp: Date.now(),
        });
      })
      .catch((error: unknown) => {
        setIsRoomSending(false);
        toast.error(t('composer.room.sendFailed'), {
          description: t(roomSendFailureKey(error)),
          duration: 0,
          action: {
            label: t('action.retry'),
            onClick: () => sendToRoom(groupId, message, attachedItems),
          },
        });
        console.error('Failed to send room message:', error);
      });
  };

  const handleSteerSend = (steerText: string) => {
    if (steerTimerRef.current) {
      clearTimeout(steerTimerRef.current);
    }
    setRecentSteer(steerText);
    setPrompt('');
    void dispatchPromptToAgent(steerText);
    steerTimerRef.current = setTimeout(() => {
      setRecentSteer(null);
      steerTimerRef.current = null;
    }, 3000);
  };

  const resetSubmittedComposer = (): void => {
    setPrompt('');
    setMentionQuery(null);
    setActiveRefToken(null);
    attachPickedElement(null);
    setAttachments([]);
    closeAllPopovers();
  };

  const handleSend = async (): Promise<void> => {
    if (isBusy) {
      if (isGroupSession) {
        setGroupDeliveryUnavailable(true);
        toast.error(t('statusbar.state.unavailable'));
        return;
      }
      const trimmed = prompt.trim();
      if (trimmed) {
        handleSteerSend(trimmed);
        return;
      }
      triggerHaptic('cancel');
      cancelActiveStream();
      onStop?.();
      return;
    }

    const trimmed = prompt.trim();
    if (!trimmed && !pickedElement && attachments.length === 0) return;

    const element = pickedElement;
    const currentAttachments = attachments;
    const target = selectedConversationStore.get();

    // ConversationService supplies durable, selection-aware direct and room delivery.
    // Rich local attachments retain the original dispatcher, which owns their transport.
    if (target && currentAttachments.length === 0) {
      if (isGroupSession && (!trimmed || target.kind !== 'channel')) {
        setGroupDeliveryUnavailable(true);
        toast.error(t('statusbar.state.unavailable'));
        return;
      }
      try {
        const result = await sendConversationMessage({
          target,
          message: trimmed,
          elementContext:
            !isGroupSession && element
              ? {
                  selector: element.selector,
                  text: element.text,
                  outerHtml: element.summary,
                }
              : undefined,
          mentionCandidates: isGroupSession ? [] : mentionRouteCandidates,
          activeAgentId: getActiveSession()?.botId,
        });
        if (selectedConversationStore.get()?.id !== result.conversationId) return;
        if (result.status === 'rejected') {
          throw new Error('The conversation backend rejected the message.');
        }

        triggerHaptic('submit');
        recordTurnSnapshot({
          turnId: `turn-${Date.now()}`,
          prompt: trimmed,
          timestamp: Date.now(),
        });
        resetSubmittedComposer();
        if (isGroupSession) setGroupDeliveryUnavailable(false);

        for (const mention of result.mentionDeliveries.filter((delivery) => !delivery.ok)) {
          const agent = mentionCandidates.find((candidate) => candidate.id === mention.agentId);
          toast.error(t('composer.mention.deliveryFailed'), {
            description: agent?.name ?? mention.agentId,
            duration: 8000,
          });
          console.error('Failed to deliver a mention:', mention.error);
        }
      } catch (error) {
        if (selectedConversationStore.get()?.id !== target.id) return;
        if (isGroupSession) setGroupDeliveryUnavailable(true);
        toast.error(t('statusbar.state.unavailable'));
        console.error('[TwoLineComposer] Failed to send conversation message:', error);
      }
      return;
    }

    if (isGroupSession && !target) {
      setGroupDeliveryUnavailable(true);
      toast.error(t('statusbar.state.unavailable'));
      return;
    }

    const plan = planComposerSend({
      groupId: activeGroupIdStore.get(),
      sessionId: activeSessionIdStore.get(),
    });

    if (plan.target.kind === 'room') {
      sendToRoom(plan.target.groupId, trimmed, currentAttachments);
      return;
    }

    resetSubmittedComposer();
    triggerHaptic('submit');
    recordTurnSnapshot({
      turnId: `turn-${Date.now()}`,
      prompt: trimmed,
      timestamp: Date.now(),
    });

    void dispatchPromptToAgent(
      trimmed || (element ? 'Inspect and refactor attached element' : ''),
      element
        ? {
            selector: element.selector,
            text: element.text,
            outerHtml: element.summary,
          }
        : undefined,
      currentAttachments.length > 0 ? currentAttachments : undefined,
    );

    if (plan.deliverMentionsLocally) {
      deliverToMentionedAgents(trimmed, currentAttachments);
    }
  };

  const handleEnqueue = useCallback(() => {
    const trimmed = prompt.trim();
    if (!trimmed && !pickedElement && attachments.length === 0) return;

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

  const syncSelectionRef = (element: HTMLInputElement | HTMLTextAreaElement | null): void => {
    if (!element) return;
    lastKnownSelectionRef.current = {
      start: element.selectionStart ?? prompt.length,
      end: element.selectionEnd ?? prompt.length,
    };
  };

  const handleCompositionStart = (): void => {
    isComposingRef.current = true;
    composerUndo.recordDraftUndoPoint({ coalesce: false });
  };

  const handleCompositionEnd = (
    event: React.CompositionEvent<HTMLInputElement | HTMLTextAreaElement>,
  ): void => {
    isComposingRef.current = false;
    const value = event.currentTarget.value;
    const caret = event.currentTarget.selectionStart ?? value.length;
    setPrompt(value);
    setMentionQuery(findMentionQuery(value, caret));
    setMentionIndex(0);
    setActiveRefToken(parseReferenceToken(value, caret));
    lastKnownSelectionRef.current = { start: caret, end: caret };
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const value = e.target.value;
    const caret = e.target.selectionStart ?? value.length;
    lastEscTimeRef.current = 0;
    if (!isComposingRef.current) {
      composerUndo.recordDraftUndoPoint({ coalesce: true });
    }
    setPrompt(value);
    lastKnownSelectionRef.current = { start: caret, end: caret };
    setMentionQuery(findMentionQuery(value, caret));
    setMentionIndex(0);
    setActiveRefToken(parseReferenceToken(value, caret));
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const clipboardFiles: File[] = [];
    if (e.clipboardData.files && e.clipboardData.files.length > 0) {
      clipboardFiles.push(...Array.from(e.clipboardData.files));
    } else if (e.clipboardData.items && e.clipboardData.items.length > 0) {
      for (let i = 0; i < e.clipboardData.items.length; i += 1) {
        const item = e.clipboardData.items[i];
        if (item && item.kind === 'file') {
          const file = item.getAsFile();
          if (file) {
            clipboardFiles.push(file);
          }
        }
      }
    }

    if (clipboardFiles.length > 0) {
      e.preventDefault();
      ingestFiles(clipboardFiles, 'paste');
      return;
    }

    const pasted = e.clipboardData.getData('text/plain');
    if (pasted && pasted.length > MAX_DIRECT_PASTE_BYTES) {
      e.preventDefault();
      const kbSize = Math.max(1, Math.round(pasted.length / 1024));
      const newAttachment: ChatAttachment = {
        id: `paste-${Date.now()}`,
        kind: 'file',
        name: `pasted-text-${Date.now()}.txt`,
        mimeType: 'text/plain',
        sizeBytes: pasted.length,
        previewText: pasted,
        origin: 'paste',
      };
      setAttachments((prev) => [...prev, newAttachment]);
      toast.info(t('composer.paste.largeConverted', { size: `${kbSize} KB` }));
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

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    if (isUndoShortcut(e)) {
      if (composerUndo.undoDraft()) e.preventDefault();
      return;
    }
    if (isRedoShortcut(e)) {
      if (composerUndo.redoDraft()) e.preventDefault();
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

    if (e.key === 'Enter' && e.shiftKey && e.currentTarget instanceof HTMLInputElement) {
      e.preventDefault();
      const caret = e.currentTarget.selectionStart ?? prompt.length;
      composerUndo.recordDraftUndoPoint();
      setPrompt(`${prompt.slice(0, caret)}\n${prompt.slice(caret)}`);
      requestAnimationFrame(() => textareaRef.current?.setSelectionRange(caret + 1, caret + 1));
      return;
    }

    // Enter without Shift: Send (or Steer if busy)
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void handleSend();
      return;
    }

    if (e.key === '/' && prompt === '' && !isGroupSession) {
      setIsCommandMenuOpen(true);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    if (files.length === 0) return;
    ingestFiles(files, 'upload');
    e.target.value = '';
  };

  const handleRemoveAttachment = (attachmentId: string): void => {
    composerUndo.recordDraftUndoPoint();
    setAttachments((previous) => previous.filter((item) => item.id !== attachmentId));
    if (
      pickedElement &&
      (attachmentId === pickedElement.selector || attachmentId === `el-${pickedElement.selector}`)
    ) {
      attachPickedElement(null);
    }
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(true);
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
    setIsDragOver(false);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);

    const files = Array.from(e.dataTransfer.files);
    if (files.length === 0) return;
    ingestFiles(files, 'upload');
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

  const handleExportMarkdown = useCallback(() => {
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
    const markdown = formatSessionAsMarkdown(title, exportable);
    triggerFileDownload(`${slugifyFilename(title)}.md`, markdown, 'text/markdown;charset=utf-8');
    toast.success(t('toast.success.sessionExported'));
  }, [activeSessionId, t, toast]);

  const handleExportSession = (): void => {
    const session = getActiveSession();
    if (!session) return;
    const exportData = {
      app: 'Zavorth Desktop',
      version: systemInfoStore.get()?.appVersion ?? 'unknown',
      exportedAt: new Date().toISOString(),
      session,
    };
    const jsonUrl =
      'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(exportData, null, 2));
    const anchor = document.createElement('a');
    anchor.setAttribute('href', jsonUrl);
    anchor.setAttribute('download', `zavorth-session-${session.id}.json`);
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  };

  const handleToggleVoice = useCallback(() => {
    if (isRecordingVoice) {
      recognitionRef.current?.stop();
      setIsRecordingVoice(false);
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
      const recognition = new RecognitionCtor();
      recognition.continuous = true;
      recognition.interimResults = false;
      recognition.lang =
        typeof navigator !== 'undefined' && navigator.language
          ? navigator.language
          : localeStore.get();

      recognition.onresult = (event) => {
        const chunks: string[] = [];
        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const result = event.results[i];
          if (!result || !result.isFinal) continue;
          const transcript = result[0]?.transcript.trim();
          if (transcript) {
            chunks.push(transcript);
          }
        }
        if (chunks.length > 0) {
          const addition = chunks.join(' ');
          setPrompt((prev) => {
            const trimmedEnd = prev.trimEnd();
            return trimmedEnd ? `${trimmedEnd} ${addition}` : addition;
          });
        }
      };

      recognition.onerror = (event) => {
        setIsRecordingVoice(false);
        recognitionRef.current = null;
        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          toast.error(t('toast.errors.microphonePermission'));
        } else if (event.error !== 'aborted') {
          toast.error(t('composer.voice.error'));
        }
      };

      recognition.onend = () => {
        setIsRecordingVoice(false);
        recognitionRef.current = null;
      };

      recognitionRef.current = recognition;
      setIsRecordingVoice(true);
      recognition.start();
    } catch {
      setIsRecordingVoice(false);
      recognitionRef.current = null;
      toast.error(t('composer.voice.error'));
    }
  }, [isRecordingVoice, t, toast]);

  // Turn count & context projection metrics
  const activeSession = getActiveSession();
  const workspaceLabel =
    activeWorkspace?.name?.trim() ||
    activeWorkspace?.path?.split(/[\\/]/).filter(Boolean).pop() ||
    t('composer.defaultWorkspace');
  const turnsCount =
    cumulativeTokenomics?.turnsCount ??
    (isGroupSession
      ? Math.ceil(groupMessages.length / 2)
      : activeSession?.messages
        ? Math.max(1, Math.ceil(activeSession.messages.length / 2))
        : 0);
  const telemetryContextPercent =
    contextProjections?.usagePercentage ??
    (activeTelemetry?.usage ? (activeTelemetry.usage.totalTokens / 200_000) * 100 : undefined);
  const contextUsedPercent = Math.min(
    100,
    Math.max(
      0,
      Math.round(telemetryContextPercent ?? calculateUsageRatio(tokenBreakdown).percentUsed),
    ),
  );

  const isBotSession = activeSession?.workspaceId === 'bots';
  const isLegacyGroup = activeSession?.workspaceId === 'group' && !openRoomId;
  const composerPlaceholder = isLegacyGroup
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

  const handleResolvePendingApproval = (decision: 'allow' | 'deny', correction?: string) => {
    if (pendingServerApproval) {
      resolveApprovalServerRequest(pendingServerApproval.id, {
        choice: decision,
        customResponse: correction,
      });
      if (correction) {
        void dispatchPromptToAgent(correction);
      }
      return;
    }
    if (pendingRpcApproval) {
      const approvalId = String(pendingRpcApproval.id ?? pendingRpcApproval.requestId ?? '');
      void resolveGatewayApproval(approvalId, decision === 'allow' ? 'approve' : 'reject');
      if (correction) {
        void dispatchPromptToAgent(correction);
      }
    }
  };

  return (
    <div
      data-testid="composer-root"
      data-streaming={isBusy ? 'true' : 'false'}
      className="relative px-5 pb-3 pt-1 shrink-0 bg-zv-canvas select-none"
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {isDragOver && (
        <div className="absolute inset-0 z-50 flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-zv-line-strong bg-zv-canvas/90 pointer-events-none animate-in fade-in duration-100">
          <span className="text-[13px] font-medium text-zv-primary">{t('composer.dropzone.title')}</span>
          <span className="text-[11px] text-zv-secondary mt-1">{t('composer.dropzone.hint')}</span>
        </div>
      )}
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleFileChange}
        multiple
        className="hidden"
      />

      <div className="max-w-[768px] mx-auto w-full flex flex-col gap-1.5 relative">
        {isGroupSession && groupDeliveryUnavailable && (
          <div
            className="text-[11.5px] text-zv-warning px-1"
            data-testid="group-composer-unavailable"
          >
            {t('statusbar.state.unavailable')}
          </div>
        )}

        {/* Shared shell status, compaction, checkpoints, and per-session composer status. */}
        <StatusStack groups={statusStackGroups} onDismissItem={dismissStatusStackItem} />
        <ContextCompactionNotice state={compactionNotice} />
        {checkpoints.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            {checkpoints.slice(-2).map((checkpoint) => (
              <CheckpointBadge key={checkpoint.id} checkpoint={checkpoint} />
            ))}
          </div>
        )}
        {canUndoTurn && (
          <div className="flex justify-end">
            <button
              type="button"
              data-testid="composer-undo-turn"
              onClick={() => {
                const restored = undoLastTurn();
                if (restored) setPrompt(restored.prompt);
              }}
              className="text-[11px] text-zv-muted hover:text-zv-primary underline"
            >
              {t('chat.undo.label')}
            </button>
          </div>
        )}

        {/* Inline references complement room-aware agent mentions. */}
        {activeRefToken && (
          <div
            data-testid="composer-reference-popover"
            className="rounded-lg border border-zv-line bg-zv-overlay p-1.5 shadow-zv-md text-xs"
          >
            {refNotFound ? (
              <div data-testid="composer-reference-not-found" className="px-2 py-1 text-zv-muted">
                {t('chat.refs.notFound')}
              </div>
            ) : (
              <ul className="flex flex-col gap-0.5 max-h-36 overflow-y-auto">
                {refCandidates.map((candidate) => (
                  <li key={`${candidate.kind}-${candidate.id}`}>
                    <button
                      type="button"
                      onClick={() => applyReferenceCandidate(candidate)}
                      className="w-full text-left px-2 py-1 rounded hover:bg-zv-hover flex items-center justify-between gap-2"
                    >
                      <span className="font-mono truncate">{candidate.label}</span>
                      {candidate.detail && (
                        <span className="text-[10px] text-zv-muted truncate">{candidate.detail}</span>
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            )}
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
            void dispatchPromptToAgent(entry.text);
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

        {/* Picked Element Context Pill */}
        {pickedElement && (
          <div
            className="flex items-center gap-2 px-2.5 py-1 rounded-lg bg-zv-canvas border border-zv-line text-[11px] text-zv-primary w-fit shadow-zv-md transition-all animate-in fade-in duration-150"
            data-testid="composer-attachments"
          >
            <IconCrosshair size={12} className="text-zv-secondary shrink-0" />
            <span className="font-mono text-zv-primary text-[11px] font-medium">{pickedElement.selector}</span>
            <span className="text-zv-muted text-[10.5px] truncate max-w-[240px]">({pickedElement.text})</span>
            <button
              type="button"
              data-testid="composer-picked-remove"
              onClick={() => handleRemoveAttachment(`el-${pickedElement.selector}`)}
              className="ml-1 p-0.5 text-zv-muted hover:text-zv-primary rounded cursor-pointer transition-colors"
              title={t('composer.removeAttachment')}
            >
              <IconX size={11} />
            </button>
          </div>
        )}

        {/* Context Mention Chips (@file / @git / @terminal + Token Estimate) */}
        {contextChips.length > 0 && (
          <div
            className="flex flex-wrap items-center gap-1.5"
            data-testid="composer-context-chips"
          >
            {contextChips.map((chip) => (
              <span
                key={chip.handle}
                data-testid="composer-context-chip"
                className="inline-flex items-center gap-1.5 rounded-full border border-zv-line bg-zv-raised/85 px-2.5 py-0.5 text-[11px] font-medium text-zv-secondary"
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

        {/* Multimodal Attachments Tray (Images, Audio, Video, PDF, Files & Large Pastes) */}
        {attachments.length > 0 && (
          <div
            className="flex flex-wrap items-center gap-1.5"
            data-testid="composer-attachment-tray"
          >
            {attachments.map((att) => {
              const previewSrc = att.dataUrl ?? att.url;
              const kbSize =
                typeof att.sizeBytes === 'number'
                  ? Math.max(1, Math.round(att.sizeBytes / 1024))
                  : null;
              return (
                <div
                  key={att.id}
                  data-testid="composer-attachment-item"
                  data-attachment-id={att.id}
                  title={att.filePath ?? att.name}
                  className="flex items-center gap-2 px-2 py-1 rounded-xl bg-zv-raised border border-zv-line text-[11px] text-zv-secondary"
                >
                  {att.kind === 'image' && previewSrc ? (
                    <img
                      src={previewSrc}
                      alt={att.name}
                      className="size-8 rounded-lg object-cover border border-zv-line-subtle shrink-0"
                    />
                  ) : (
                    <IconFileText size={13} className="text-zv-muted shrink-0" />
                  )}
                  <div className="flex flex-col min-w-0">
                    <span
                      data-testid={`composer-attachment-${att.id}`}
                      className="truncate max-w-[160px] text-zv-primary font-medium leading-tight"
                    >
                      {att.name}
                    </span>
                    <span className="text-[10px] text-zv-muted font-mono leading-tight">
                      {att.kind === 'image'
                        ? t('modality.image')
                        : att.kind === 'audio'
                          ? t('modality.audio')
                          : att.kind === 'video'
                            ? t('modality.video')
                            : t('common.files')}
                      {kbSize !== null ? ` · ${kbSize}KB` : ''}
                    </span>
                  </div>
                  <button
                    type="button"
                    data-testid={`composer-attachment-remove-${att.id}`}
                    onClick={() => handleRemoveAttachment(att.id)}
                    title={t('composer.removeAttachment')}
                    aria-label={t('composer.removeAttachment')}
                    className="p-0.5 text-zv-muted hover:text-zv-primary transition-colors cursor-pointer shrink-0"
                  >
                    <IconX size={11} />
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {/* Morph in place: Active Server Request / Approval / Clarify / Sudo / Secret */}
        {pendingServerApproval || pendingRpcApproval ? (
          <ApprovalDock
            id={pendingServerApproval?.id ?? String(pendingRpcApproval?.id ?? '')}
            title={pendingServerApproval?.title ?? String(pendingRpcApproval?.title ?? '')}
            description={pendingServerApproval?.description ?? String(pendingRpcApproval?.description ?? '')}
            command={pendingServerApproval?.command ?? (typeof pendingRpcApproval?.command === 'string' ? pendingRpcApproval.command : undefined)}
            toolName={pendingServerApproval?.toolName ?? (typeof pendingRpcApproval?.toolName === 'string' ? pendingRpcApproval.toolName : undefined)}
            riskLevel={pendingServerApproval?.riskLevel ?? 'medium'}
            onAllow={() => handleResolvePendingApproval('allow')}
            onDeny={() => handleResolvePendingApproval('deny')}
            onDenyAndSteer={(correction) => handleResolvePendingApproval('deny', correction)}
          />
        ) : activeServerRequest?.kind === 'clarify' ? (
          <ClarifyDock
            id={activeServerRequest.id}
            question={activeServerRequest.question}
            options={activeServerRequest.options}
            multiSelect={activeServerRequest.multiSelect}
            onSubmit={(answer) => resolveClarifyServerRequest(activeServerRequest.id, answer)}
            onSkip={() => rejectServerRequest(activeServerRequest.id, 'User skipped clarify')}
          />
        ) : activeServerRequest?.kind === 'sudo' || activeServerRequest?.kind === 'secret' ? (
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
            {/* Slim & Thin Composer Card: ONLY + (left), <textarea>, and Mic + Send/Stop (right) */}
            <div className="relative bg-zv-raised border border-zv-line/90 focus-within:border-zv-line-strong rounded-2xl px-2.5 py-1.5 shadow-[0_4px_16px_-4px_rgba(0,0,0,0.3)] transition-colors flex items-end gap-1.5">
              {/* Left: Plus (+) Attach / Command button */}
              <div className="relative shrink-0 flex items-center mb-0.5" ref={commandRef}>
                <button
                  type="button"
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
                      onSelectCommand={(cmd) => {
                        setIsCommandMenuOpen(false);
                        if (cmd === 'file') fileInputRef.current?.click();
                        else if (cmd === '/permission') setIsPermissionOpen(true);
                        else if (cmd === '/model') setIsModelOpen(true);
                        else if (cmd === '/export') {
                          handleExportMarkdown();
                          handleExportSession();
                        }
                        else if (cmd === '/preview-select') onTriggerPick?.();
                        else if (cmd === '/connectors') setIsConnectorsOpen(true);
                        else if (cmd.startsWith('/')) setPrompt(`${cmd} `);
                      }}
                      onClose={() => setIsCommandMenuOpen(false)}
                    />
                  </div>
                )}
              </div>

              {/* Center: Auto-growing Textarea starting at single-line rows={1} */}
              {prompt.includes('\n') ? (
                <textarea
                  ref={(element) => {
                    textareaRef.current = element;
                  }}
                  rows={1}
                  value={prompt}
                  onChange={handleInputChange}
                  onKeyDown={handleKeyDown}
                  onPaste={handlePaste}
                  onSelect={(event) => syncSelectionRef(event.currentTarget)}
                  onCompositionStart={handleCompositionStart}
                  onCompositionEnd={handleCompositionEnd}
                  placeholder={composerPlaceholder}
                  className="flex-1 bg-transparent border-0 outline-none font-sans antialiased text-[13.5px] leading-[1.5] tracking-[-0.005em] text-zv-primary placeholder-zv-muted/70 font-normal resize-none py-1 custom-scrollbar min-h-[24px]"
                  aria-autocomplete="list"
                  aria-expanded={isMentionOpen}
                  data-testid="composer-input"
                />
              ) : (
                <input
                  ref={(element) => {
                    textareaRef.current = element;
                  }}
                  type="text"
                  value={prompt}
                  onChange={handleInputChange}
                  onKeyDown={handleKeyDown}
                  onPaste={handlePaste}
                  onSelect={(event) => syncSelectionRef(event.currentTarget)}
                  onCompositionStart={handleCompositionStart}
                  onCompositionEnd={handleCompositionEnd}
                  placeholder={composerPlaceholder}
                  className="flex-1 bg-transparent border-0 outline-none font-sans antialiased text-[13.5px] leading-[1.5] tracking-[-0.005em] text-zv-primary placeholder-zv-muted/70 font-normal py-1 min-h-[24px]"
                  aria-autocomplete="list"
                  aria-expanded={isMentionOpen}
                  data-testid="composer-input"
                />
              )}

              {/* Right: Voice Mic & Send / Stop Buttons */}
              <div className="flex items-center gap-1 shrink-0 mb-0.5">
                <button
                  type="button"
                  onClick={handleToggleVoice}
                  aria-pressed={isRecordingVoice}
                  data-testid="composer-voice-btn"
                  className={`w-7 h-7 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
                    isRecordingVoice
                      ? 'bg-zv-danger-soft text-zv-danger ring-1 ring-zv-line-danger animate-pulse'
                      : 'text-zv-muted hover:text-zv-primary hover:bg-zv-hover'
                  }`}
                  title={
                    isRecordingVoice
                      ? t('composer.voice.listening')
                      : t('composer.voice')
                  }
                  aria-label={
                    isRecordingVoice
                      ? t('composer.voice.listening')
                      : t('composer.voice')
                  }
                >
                  <IconMicrophone size={15} stroke={1.4} />
                </button>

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
                ) : (
                  <button
                    type="button"
                    disabled={
                      (!prompt.trim() && !pickedElement && attachments.length === 0) ||
                      isRoomSending ||
                      isLegacyGroup
                    }
                    onClick={handleSend}
                    data-testid="composer-send"
                    className={`w-7 h-7 rounded-full flex items-center justify-center transition-all duration-150 shrink-0 ${
                      (prompt.trim() || pickedElement || attachments.length > 0) && !isRoomSending
                        ? isBusy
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
                    <span data-testid="composer-send-btn" className="contents">
                      {isBusy && prompt.trim() ? (
                        <IconBolt size={14} stroke={1.75} />
                      ) : (
                        <IconArrowUp size={14} stroke={2} />
                      )}
                    </span>
                  </button>
                )}
              </div>

              {isMentionOpen && (
                <MentionPopover
                  candidates={mentionMatches}
                  activeIndex={mentionIndex}
                  onSelect={acceptMention}
                  onHover={setMentionIndex}
                />
              )}
            </div>

            {/* Session-scoped controls (workspace, mode, model, effort) have no
                meaning for a room: a room has no single session to configure. */}
            {!isGroupSession && (
            <div
              data-testid="composer-session-controls"
              className="px-1.5 pt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-zv-muted select-none"
            >
              {/* Left Controls: Workspace, Mode, Model, Effort */}
              <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                {!isBotSession && activeWorkspace && (
                  <div className="relative shrink-0" ref={workspaceMenuRef}>
                    <button
                      type="button"
                      onClick={() => {
                        const nextState = !isWorkspaceMenuOpen;
                        closeAllPopovers();
                        setIsWorkspaceMenuOpen(nextState);
                      }}
                      className="flex items-center gap-1.5 text-[11.5px] text-zv-secondary hover:text-zv-primary py-0.5 px-2 rounded-md hover:bg-zv-hover transition-colors cursor-pointer select-none whitespace-nowrap shrink-0"
                      title={`${t('composer.projectHint')}: ${workspaceLabel}`}
                    >
                      <IconFolder size={12} stroke={1.4} className="text-zv-muted shrink-0" />
                      <span className="font-medium truncate max-w-[130px]">{workspaceLabel}</span>
                      <IconChevronDown size={10} stroke={1.5} className="text-zv-muted shrink-0" />
                    </button>

                    {isWorkspaceMenuOpen && (
                      <div
                        className="absolute bottom-full left-0 mb-2 w-[260px] bg-zv-overlay border border-zv-line rounded-xl shadow-xl p-1.5 z-50 flex flex-col gap-0.5 text-[12px] select-none animate-in fade-in zoom-in-95 duration-100"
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

                <div className="relative shrink-0" ref={permissionRef}>
                  <button
                    type="button"
                    onClick={() => {
                      const nextState = !isPermissionOpen;
                      closeAllPopovers();
                      setIsPermissionOpen(nextState);
                    }}
                    className="flex items-center gap-1.5 text-[11.5px] font-medium text-zv-secondary hover:text-zv-primary px-2 py-0.5 rounded-md hover:bg-zv-hover transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    title={`${t('composer.permissionHint')} (${mode})`}
                  >
                    <IconLockCheck size={12} stroke={1.5} className="text-zv-muted shrink-0" />
                    <span>{formatCompactModeLabel(mode, t)}</span>
                    <IconChevronDown size={10} stroke={1.5} className="text-zv-muted shrink-0" />
                  </button>

                  {isPermissionOpen && (
                    <div className="absolute bottom-full left-0 mb-2 z-50">
                      <PermissionPopover
                        currentMode={mode}
                        onSelectMode={(m) => {
                          void updatePermissionMode(m);
                        }}
                        onClose={() => setIsPermissionOpen(false)}
                      />
                    </div>
                  )}
                </div>

                <div className="relative shrink-0" ref={modelRef}>
                  <button
                    type="button"
                    onClick={() => {
                      const nextState = !isModelOpen;
                      closeAllPopovers();
                      setIsModelOpen(nextState);
                    }}
                    className="flex items-center gap-1.5 text-[11.5px] font-medium text-zv-secondary hover:text-zv-primary px-2 py-0.5 rounded-md hover:bg-zv-hover transition-colors cursor-pointer shrink-0"
                    title={t('composer.modelHint')}
                  >
                    {selectedModel.id.toLowerCase() === 'auto' ? (
                      <IconCpu size={12} stroke={1.5} className="text-zv-muted shrink-0" />
                    ) : (
                      <ProviderIcon
                        providerId={selectedModel.provider}
                        providerName={selectedModel.provider}
                        size={12}
                        className="text-zv-muted shrink-0"
                      />
                    )}
                    <span className="truncate max-w-[130px]">
                      {selectedModel.id.toLowerCase() === 'auto' ? t('common.auto') : selectedModel.name}
                    </span>
                    <IconChevronDown
                      size={10}
                      className={`text-zv-muted transition-transform duration-150 ${
                        isModelOpen ? 'rotate-180' : 'rotate-0'
                      }`}
                    />
                  </button>

                  {isModelOpen && (
                    <div className="absolute bottom-full left-0 mb-2 z-50">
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

                <div className="relative shrink-0" ref={effortPanelRef}>
                  <button
                    type="button"
                    onClick={() => {
                      const nextState = !isEffortPanelOpen;
                      closeAllPopovers();
                      setIsEffortPanelOpen(nextState);
                    }}
                    className={`flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-md transition-colors cursor-pointer shrink-0 ${
                      isEffortPanelOpen
                        ? 'bg-zv-overlay text-zv-primary'
                        : 'text-zv-muted hover:bg-zv-hover hover:text-zv-primary'
                    }`}
                    title={t('effort.selector.hint')}
                  >
                    <span>{effort}</span>
                    <IconChevronDown size={9} className="text-zv-muted" />
                  </button>

                  {isEffortPanelOpen && (
                    <div className="absolute bottom-full left-0 mb-2 w-[340px] z-50 animate-in fade-in zoom-in-95 duration-100">
                      <EffortPanel
                        currentLevel={normalizeEffortAlias(effort)}
                        onSelectLevel={(lvl) => {
                          updateEffortLevel(lvl);
                          setIsEffortPanelOpen(false);
                        }}
                        onClose={() => setIsEffortPanelOpen(false)}
                      />
                    </div>
                  )}
                </div>

                {isConnectorsOpen && (
                  <div ref={connectorsRef} className="absolute bottom-full left-0 mb-2 z-50">
                    <ConnectorsPopover onClose={() => setIsConnectorsOpen(false)} />
                  </div>
                )}
              </div>

              {/* Right subtle readout: Turns · (tok/s) · Context % */}
              <div className="flex items-center gap-2.5 text-[11px] font-mono text-zv-muted/70 tabular-nums shrink-0 ml-auto">
                {isBusy && (
                  <span
                    data-testid="composer-streaming-badge"
                    className="inline-flex items-center gap-1 text-zv-primary text-[10.5px]"
                  >
                    <GlyphSpinner label={t('status.working')} />
                    <span>{t('status.working')}</span>
                  </span>
                )}
                <span>
                  {turnsCount === 1
                    ? t('common.turnsSingle', { count: turnsCount })
                    : t('common.turnsCount', { count: turnsCount })}
                </span>
                {activeTelemetry?.tokensPerSecond ? (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{t('common.tokensPerSecond', { value: Math.round(activeTelemetry.tokensPerSecond) })}</span>
                  </>
                ) : null}
                <span aria-hidden="true">·</span>
                <div
                  className="flex items-center gap-1.5"
                  title={t('common.contextUsed')}
                >
                  <span
                    className="size-2.5 rounded-full shrink-0"
                    role="img"
                    aria-label={`${t('common.contextLabel')} ${contextUsedPercent}%`}
                    style={{
                      background: `conic-gradient(var(--zv-alias-text-secondary) ${contextUsedPercent * 3.6}deg, var(--zv-alias-border-default) 0)`,
                      WebkitMaskImage: 'radial-gradient(circle, transparent 0 55%, #000 57%)',
                      maskImage: 'radial-gradient(circle, transparent 0 55%, #000 57%)',
                    }}
                  />
                  <span>{contextUsedPercent}%</span>
                </div>
              </div>
            </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};
