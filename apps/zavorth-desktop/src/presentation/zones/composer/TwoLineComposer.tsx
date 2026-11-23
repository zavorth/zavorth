import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { useStore } from '@nanostores/react';
import {
  IconPlus,
  IconArrowUp,
  IconChevronDown,
  IconMicrophone,
  IconPlayerStop,
  IconCrosshair,
  IconX,
  IconFolder,
  IconFolderPlus,
  IconCheck,
  IconArrowBackUp,
  IconBolt,
  IconFileText,
  IconShieldCheck,
  IconSparkles,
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
  initRuntimeSync,
  isStreamingStore,
  dispatchPromptToAgent,
  deliverPromptToBot,
  cancelActiveStream,
  botsStore,
  activeSessionIdStore,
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
  activeGroupIdStore,
  approvalsStore,
  chatMessagesStore,
  chatSessionIdStore,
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
} from '../../../core/composer/useComposerQueueUndo';
import { planComposerSend } from '../../../core/gateway/roomSendPlan';
import { roomSendFailureKey } from '../../../core/gateway/roomSendFailure';
import { buildRoomMentionCandidates } from '../../../core/gateway/roomMentions';
import { useRoomMembers } from '../../../core/gateway/useRoomMembers';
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
import { EffortPanel, normalizeEffortAlias, useToast, useTranslator, type MessageKey } from '@zavorth/ui';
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

interface LargePasteAttachment {
  readonly id: string;
  readonly name: string;
  readonly size: number;
  readonly content: string;
}

const MAX_DIRECT_PASTE_BYTES = 65_536;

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

export const TwoLineComposer: React.FC<ComposerProps> = ({
  isRunning = false,
  onStop,
  initialPrompt = '',
  onTriggerPick,
}) => {
  const t = useTranslator();
  const toast = useToast();
  const [prompt, setPrompt] = useState(initialPrompt);
  const [pasteAttachments, setPasteAttachments] = useState<readonly LargePasteAttachment[]>([]);
  const [recentSteer, setRecentSteer] = useState<string | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);

  const selectedModel = useStore(selectedModelStore);
  const effort = useStore(effortLevelStore);
  const mode = useStore(permissionModeStore);
  const pickedElement = useStore(pickedElementStore);
  const activeWorkspace = useStore(activeWorkspaceStore);
  const projects = useStore(projectsStore);
  const isStreaming = useStore(isStreamingStore);
  const bots = useStore(botsStore);
  const openRoomId = useStore(activeGroupIdStore);
  const activeSessionId = useStore(activeSessionIdStore);
  const roomMembers = useRoomMembers(openRoomId);

  const activeServerRequest = useStore(activeServerRequestStore);
  const pendingApprovals = useStore(approvalsStore);
  const activeTelemetry = useStore($activeReasoningTelemetry);
  const contextProjections = useStore($currentContextProjections);
  const cumulativeTokenomics = useStore($sessionCumulativeSummary);

  const [isRoomSending, setIsRoomSending] = useState(false);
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
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const lastEscTimeRef = useRef<number>(0);
  const steerTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const isBusy = isStreaming || isRunning;

  // Composer queue and draft undo integration
  const composerUndo = useComposerQueueUndo({
    sessionKey: activeSessionId,
    isBusy,
    isOnline: true,
    onDispatchQueuedEntry: async (entry) => {
      await dispatchPromptToAgent(entry.text);
      return true;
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
  const mentionMatches = useMemo(
    () => (mentionQuery ? filterMentionCandidates(mentionCandidates, mentionQuery.text) : []),
    [mentionCandidates, mentionQuery],
  );
  const isMentionOpen = mentionQuery !== null && mentionMatches.length > 0;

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

  const deliverToMentionedAgents = (message: string) => {
    if (!message) return;
    const activeBotId = getActiveSession()?.botId;
    for (const mention of resolveMentions(message, mentionCandidates)) {
      if (mention.botId === activeBotId) continue;
      const agent = mentionCandidates.find((candidate) => candidate.id === mention.botId);
      void deliverPromptToBot(mention.botId, message).catch((error: unknown) => {
        toast.error(t('composer.mention.deliveryFailed'), {
          description: agent?.name ?? mention.handle,
          duration: 8000,
        });
        console.error('Failed to deliver mention:', error);
      });
    }
  };

  const sendToRoom = (groupId: string, message: string): void => {
    if (isRoomSending) return;
    setIsRoomSending(true);
    setMentionQuery(null);
    closeAllPopovers();

    void sendRoomMessageToGateway(groupId, message)
      .then(() => {
        setPrompt('');
        attachPickedElement(null);
        setPasteAttachments([]);
        setIsRoomSending(false);
      })
      .catch((error: unknown) => {
        setIsRoomSending(false);
        toast.error(t('composer.room.sendFailed'), {
          description: t(roomSendFailureKey(error)),
          duration: 0,
          action: {
            label: t('action.retry'),
            onClick: () => sendToRoom(groupId, message),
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

  const handleSend = () => {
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
    if (!trimmed && !pickedElement && pasteAttachments.length === 0) return;

    const element = pickedElement;
    const plan = planComposerSend({
      groupId: activeGroupIdStore.get(),
      sessionId: activeSessionIdStore.get(),
    });

    if (plan.target.kind === 'room') {
      sendToRoom(plan.target.groupId, trimmed);
      return;
    }

    const fullMessage = pasteAttachments.length > 0
      ? `${trimmed}\n\n[Attachments: ${pasteAttachments.map((a) => a.name).join(', ')}]`
      : trimmed;

    setPrompt('');
    setMentionQuery(null);
    attachPickedElement(null);
    setPasteAttachments([]);
    closeAllPopovers();

    void dispatchPromptToAgent(
      fullMessage || 'Inspect and refactor attached element',
      element
        ? {
            selector: element.selector,
            text: element.text,
            outerHtml: element.summary,
          }
        : undefined,
    );

    if (plan.deliverMentionsLocally) {
      deliverToMentionedAgents(fullMessage);
    }
  };

  const handleEnqueue = useCallback(() => {
    const trimmed = prompt.trim();
    if (!trimmed && !pickedElement && pasteAttachments.length === 0) return;

    composerUndo.enqueuePrompt({
      text: trimmed,
      attachments: pickedElement
        ? [{ id: pickedElement.selector, kind: 'element', label: pickedElement.selector, refText: pickedElement.text }]
        : [],
    });

    setPrompt('');
    attachPickedElement(null);
    setPasteAttachments([]);
  }, [composerUndo, pickedElement, pasteAttachments, prompt]);

  const handleInputChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const value = e.target.value;
    lastEscTimeRef.current = 0;
    composerUndo.recordDraftUndoPoint({ coalesce: true });
    setPrompt(value);

    const caret = e.target.selectionStart ?? value.length;
    setMentionQuery(findMentionQuery(value, caret));
    setMentionIndex(0);
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const pasted = e.clipboardData.getData('text/plain');
    if (pasted && pasted.length > MAX_DIRECT_PASTE_BYTES) {
      e.preventDefault();
      const kbSize = Math.round(pasted.length / 1024);
      const newAttachment: LargePasteAttachment = {
        id: `paste-${Date.now()}`,
        name: `pasted-text-${Date.now()}.txt`,
        size: pasted.length,
        content: pasted,
      };
      setPasteAttachments((prev) => [...prev, newAttachment]);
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

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (isUndoShortcut(e)) {
      e.preventDefault();
      composerUndo.undoDraft();
      return;
    }
    if (isRedoShortcut(e)) {
      e.preventDefault();
      composerUndo.redoDraft();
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

    // Enter without Shift: Send (or Steer if busy)
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
      return;
    }

    if (e.key === '/' && prompt === '') {
      setIsCommandMenuOpen(true);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    const names = Array.from(files)
      .map((f) => f.name)
      .join(', ');
    setPrompt((prev) => `${prev.trim()} @${names} `.trimStart());
    e.target.value = '';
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

    const textExtensions = ['.txt', '.md', '.ts', '.tsx', '.js', '.jsx', '.json', '.yaml', '.yml', '.toml', '.env', '.sh', '.py', '.rs', '.go', '.html', '.css', '.scss'];
    const binaryAttachments: LargePasteAttachment[] = [];

    for (const file of files) {
      const ext = `.${file.name.split('.').pop()?.toLowerCase() ?? ''}`;
      const isText = textExtensions.includes(ext);

      if (isText && file.size <= MAX_DIRECT_PASTE_BYTES) {
        const reader = new FileReader();
        reader.onload = (ev) => {
          const content = ev.target?.result;
          if (typeof content === 'string') {
            setPasteAttachments((prev) => [
              ...prev,
              { id: `file-${Date.now()}-${file.name}`, name: file.name, size: file.size, content },
            ]);
          }
        };
        reader.readAsText(file);
      } else {
        binaryAttachments.push({
          id: `file-${Date.now()}-${file.name}`,
          name: file.name,
          size: file.size,
          content: '',
        });
      }
    }

    if (binaryAttachments.length > 0) {
      setPasteAttachments((prev) => [...prev, ...binaryAttachments]);
    }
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
      recognition.lang = typeof navigator !== 'undefined' && navigator.language ? navigator.language : 'en-US';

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
    (activeSession?.messages ? Math.max(1, Math.ceil(activeSession.messages.length / 2)) : 0);
  const contextUsedPercent = Math.min(
    100,
    Math.max(0, Math.round(contextProjections?.usagePercentage ?? (activeTelemetry?.usage ? (activeTelemetry.usage.totalTokens / 200_000) * 100 : 0))),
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
          <div className="flex items-center gap-2 px-2.5 py-1 rounded-lg bg-zv-canvas border border-zv-line text-[11px] text-zv-primary w-fit shadow-zv-md transition-all animate-in fade-in duration-150">
            <IconCrosshair size={12} className="text-zv-secondary shrink-0" />
            <span className="font-mono text-zv-primary text-[11px] font-medium">{pickedElement.selector}</span>
            <span className="text-zv-muted text-[10.5px] truncate max-w-[240px]">({pickedElement.text})</span>
            <button
              type="button"
              onClick={() => attachPickedElement(null)}
              className="ml-1 p-0.5 text-zv-muted hover:text-zv-primary rounded cursor-pointer transition-colors"
              title={t('composer.removeAttachment')}
            >
              <IconX size={11} />
            </button>
          </div>
        )}

        {/* Converted Large Paste Chips */}
        {pasteAttachments.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {pasteAttachments.map((att) => (
              <div
                key={att.id}
                className="flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-zv-raised border border-zv-line text-[11px] text-zv-secondary"
              >
                <IconFileText size={12} />
                <span className="truncate max-w-[140px]">{att.name}</span>
                <span className="text-[10px] text-zv-muted font-mono">{Math.round(att.size / 1024)}KB</span>
                <button
                  type="button"
                  onClick={() => setPasteAttachments((prev) => prev.filter((a) => a.id !== att.id))}
                  className="hover:text-zv-primary transition-colors cursor-pointer"
                >
                  <IconX size={11} />
                </button>
              </div>
            ))}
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
                        else if (cmd === '/export') handleExportMarkdown();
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
              <textarea
                ref={textareaRef}
                rows={1}
                value={prompt}
                onChange={handleInputChange}
                onKeyDown={handleKeyDown}
                onPaste={handlePaste}
                placeholder={composerPlaceholder}
                className="flex-1 bg-transparent border-0 outline-none text-[13.5px] leading-[1.5] text-zv-primary placeholder-zv-muted/70 font-normal resize-none py-1 custom-scrollbar min-h-[24px]"
                aria-autocomplete="list"
                aria-expanded={isMentionOpen}
                data-testid="composer-input"
              />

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
                    className="w-7 h-7 rounded-full bg-zv-danger-solid text-zv-danger-contrast hover:bg-zv-danger-hover flex items-center justify-center transition-all cursor-pointer animate-pulse"
                    title={t('composer.stopStreaming')}
                    aria-label={t('composer.stopStreaming')}
                  >
                    <IconPlayerStop size={12} className="fill-white" />
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={
                      (!prompt.trim() && !pickedElement && pasteAttachments.length === 0) ||
                      isRoomSending ||
                      isLegacyGroup
                    }
                    onClick={handleSend}
                    className={`w-7 h-7 rounded-full flex items-center justify-center transition-all ${
                      (prompt.trim() || pickedElement || pasteAttachments.length > 0) && !isRoomSending
                        ? isBusy
                          ? 'bg-zv-warning-solid text-zv-warning-contrast hover:opacity-90 cursor-pointer'
                          : 'bg-zv-primary text-zv-canvas hover:opacity-90 cursor-pointer shadow-sm'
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
                    {isBusy && prompt.trim() ? (
                      <IconBolt size={14} stroke={1.75} />
                    ) : (
                      <IconArrowUp size={14} stroke={2} />
                    )}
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

            {/* Single Simplified Controls Row DIRECTLY BELOW the composer box */}
            <div className="px-1.5 pt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-zv-muted select-none">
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
                    <IconShieldCheck size={12} stroke={1.4} className="text-zv-muted shrink-0" />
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
                      <IconSparkles size={12} stroke={1.4} className="text-zv-muted shrink-0" />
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
          </>
        )}
      </div>
    </div>
  );
};
