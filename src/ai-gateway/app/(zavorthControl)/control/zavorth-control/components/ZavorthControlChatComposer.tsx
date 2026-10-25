import React, {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type KeyboardEvent,
} from 'react';
import {
  ZavorthControlSlashPopover,
  type SlashCommandItem,
} from './ZavorthControlSlashPopover.js';
import {
  IconBolt,
  IconTarget,
  IconTools,
  IconBrain,
  IconEye,
  IconMusic,
  IconVideo,
  IconCode,
  IconFileText,
  IconPackage,
  IconPaperclip,
} from '@tabler/icons-react';

export type ComposerExecutionMode = 'chat' | 'goal' | 'swarm';
export type ZavorthExecutionMode = ComposerExecutionMode;

export type ReasoningEffortLevel = 'low' | 'medium' | 'deep';
export type ZavorthReasoningEffort = ReasoningEffortLevel;
export type ZavorthReasoningLevel = ReasoningEffortLevel;

export interface ComposerAttachment {
  id: string;
  name: string;
  size: number;
  sizeBytes?: number;
  mimeType?: string;
  type?: string;
  url?: string;
  previewUrl?: string;
  content?: string;
}

export type ZavorthAttachment = ComposerAttachment;
export type ZavorthAttachmentItem = ComposerAttachment;

export interface ModelOption {
  id: string;
  label?: string;
  name?: string;
  provider?: string;
  contextWindow?: number;
  reasoningSupport?: boolean;
}

export type ZavorthModelOption = ModelOption;

export interface ZavorthControlChatComposerProps {
  mode?: ComposerExecutionMode;
  onModeChange?: (mode: ComposerExecutionMode) => void;
  selectedModel?: string;
  onModelChange?: (modelId: string) => void;
  availableModels?: ModelOption[];
  reasoningLevel?: ReasoningEffortLevel;
  onReasoningLevelChange?: (level: ReasoningEffortLevel) => void;
  reasoningEffort?: ReasoningEffortLevel;
  onReasoningChange?: (level: ReasoningEffortLevel) => void;
  prompt?: string;
  draft?: string;
  onPromptChange?: (prompt: string) => void;
  onDraftChange?: (draft: string) => void;
  onSend?: (
    prompt: string,
    options?: {
      mode: ComposerExecutionMode;
      model: string;
      reasoning: ReasoningEffortLevel;
      attachments: ComposerAttachment[];
    }
  ) => void;
  onStop?: () => void;
  isRunning?: boolean;
  sending?: boolean;
  disabled?: boolean;
  attachments?: ComposerAttachment[];
  onAddAttachment?: (file: File | ComposerAttachment) => void;
  onAddAttachments?: (files: FileList | File[]) => void;
  onRemoveAttachment?: (attachmentId: string) => void;
  estimatedTokens?: number;
  tokenCount?: number | null;
  maxTokens?: number;
  placeholder?: string;
  onSlashCommand?: (command: string) => void;
  onSlashTrigger?: (query: string) => void;
  customCommands?: SlashCommandItem[];
}

export const DEFAULT_AVAILABLE_MODELS: ModelOption[] = [
  { id: 'gpt-5', label: 'GPT-5', name: 'GPT-5', provider: 'OpenAI', reasoningSupport: true },
  { id: 'claude-opus', label: 'Claude Opus', name: 'Claude Opus', provider: 'Anthropic', reasoningSupport: true },
  { id: 'gemini-2.5-pro', label: 'Gemini 2.5 Pro', name: 'Gemini 2.5 Pro', provider: 'Google', reasoningSupport: true },
  { id: 'qwen-local', label: 'Qwen Local', name: 'Qwen Local', provider: 'Local', reasoningSupport: false },
];

function formatBytes(bytes: number): string {
  if (bytes <= 0 || !Number.isFinite(bytes)) {
    return '0 B';
  }
  const units = ['B', 'KB', 'MB', 'GB'];
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const size = bytes / Math.pow(1024, index);
  return `${size.toFixed(index === 0 ? 0 : 1)} ${units[index]}`;
}

function getFileIcon(filename: string, mimeType?: string): React.ComponentType<{ className?: string }> {
  const ext = filename.split('.').pop()?.toLowerCase() ?? '';
  if (mimeType?.startsWith('image/') || ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg'].includes(ext)) {
    return IconEye;
  }
  if (mimeType?.startsWith('audio/') || ['mp3', 'wav', 'ogg', 'm4a'].includes(ext)) {
    return IconMusic;
  }
  if (mimeType?.startsWith('video/') || ['mp4', 'webm', 'mov'].includes(ext)) {
    return IconVideo;
  }
  if (['ts', 'tsx', 'js', 'jsx', 'json', 'py', 'rs', 'go', 'html', 'css'].includes(ext)) {
    return IconCode;
  }
  if (['pdf', 'doc', 'docx', 'txt', 'md'].includes(ext)) {
    return IconFileText;
  }
  if (['zip', 'tar', 'gz', 'rar'].includes(ext)) {
    return IconPackage;
  }
  return IconPaperclip;
}

export function ZavorthControlChatComposer({
  mode = 'chat',
  onModeChange,
  selectedModel = 'gpt-5',
  onModelChange,
  availableModels = DEFAULT_AVAILABLE_MODELS,
  reasoningLevel,
  onReasoningLevelChange,
  reasoningEffort,
  onReasoningChange,
  prompt,
  draft,
  onPromptChange,
  onDraftChange,
  onSend,
  onStop,
  isRunning = false,
  sending = false,
  disabled = false,
  attachments = [],
  onAddAttachment,
  onAddAttachments,
  onRemoveAttachment,
  estimatedTokens,
  tokenCount,
  maxTokens = 8192,
  placeholder,
  onSlashCommand,
  onSlashTrigger,
  customCommands,
}: ZavorthControlChatComposerProps) {
  const activePrompt = prompt ?? draft ?? '';
  const activeRunning = isRunning || sending;
  const activeReasoning: ReasoningEffortLevel = reasoningLevel ?? reasoningEffort ?? 'medium';

  const [internalMode, setInternalMode] = useState<ComposerExecutionMode>(mode);
  const [internalModel, setInternalModel] = useState<string>(selectedModel);
  const [internalReasoning, setInternalReasoning] = useState<ReasoningEffortLevel>(activeReasoning);
  const [isDraggingOver, setIsDraggingOver] = useState<boolean>(false);
  const [slashPopoverOpen, setSlashPopoverOpen] = useState<boolean>(false);
  const [slashQuery, setSlashQuery] = useState<string>('');

  // Predictive ghost suggestions (tab-to-complete)
  const [ghostSuggestion, setGhostSuggestion] = useState<string>('');
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Ghost text predictor based on active prompt with configurable debounce delay
  useEffect(() => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }

    if (!activePrompt.trim()) {
      setGhostSuggestion('');
      return;
    }

    debounceTimerRef.current = setTimeout(() => {
      const lower = activePrompt.toLowerCase().trim();
      let predicted = '';
      if (lower === 'review') {
        predicted = ' latest code changes and verify anti-regression bounds';
      } else if (lower === 'test') {
        predicted = ' all test suites and ensure verification passes';
      } else if (lower === 'export') {
        predicted = ' bot persona bundle to .zavorth-bot.json';
      } else if (lower === 'import') {
        predicted = ' bot persona and configure execution isolation';
      } else if (lower === 'fix') {
        predicted = ' UI layout issues and token misalignment';
      } else if (lower === 'explain') {
        predicted = ' architecture contracts and domain boundaries';
      } else if (lower === 'refactor') {
        predicted = ' code cleanly preserving all existing functionality';
      } else if (lower === 'create' || lower === 'forge') {
        predicted = ' a new sovereign bot specialist for this repository';
      }
      setGhostSuggestion(predicted);
    }, 300);

    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
    };
  }, [activePrompt]);

  const acceptGhostSuggestion = useCallback(() => {
    if (!ghostSuggestion) return;
    const nextPrompt = activePrompt + (activePrompt.endsWith(' ') ? '' : ' ') + ghostSuggestion.trimStart();
    onPromptChange?.(nextPrompt);
    onDraftChange?.(nextPrompt);
    setGhostSuggestion('');
  }, [activePrompt, ghostSuggestion, onPromptChange, onDraftChange]);

  // Sync prop changes to local state
  useEffect(() => {
    setInternalMode(mode);
  }, [mode]);

  useEffect(() => {
    setInternalModel(selectedModel);
  }, [selectedModel]);

  useEffect(() => {
    setInternalReasoning(activeReasoning);
  }, [activeReasoning]);

  // Auto-resize textarea height
  const adjustTextareaHeight = useCallback(() => {
    const textarea = textareaRef.current;
    if (!textarea) {
      return;
    }
    textarea.style.height = 'auto';
    const minHeight = 44;
    const maxHeight = 220;
    const nextHeight = Math.min(Math.max(textarea.scrollHeight, minHeight), maxHeight);
    textarea.style.height = `${nextHeight}px`;
  }, []);

  useEffect(() => {
    adjustTextareaHeight();
  }, [activePrompt, adjustTextareaHeight]);

  // Mode placeholder selection
  const resolvedPlaceholder =
    placeholder ??
    (internalMode === 'goal'
      ? 'Define your mission goal and subtasks... (type / for commands)'
      : internalMode === 'swarm'
      ? 'Describe swarm task for multi-agent dispatch... (type / for commands)'
      : 'Message for Zavorth... (type / for commands)');

  // Token count calculation
  const calculatedTokens =
    estimatedTokens ??
    tokenCount ??
    Math.ceil(activePrompt.length / 4) + attachments.length * 80;

  const handleModeChange = (newMode: ComposerExecutionMode) => {
    setInternalMode(newMode);
    onModeChange?.(newMode);
  };

  const handleModelChange = (newModel: string) => {
    setInternalModel(newModel);
    onModelChange?.(newModel);
  };

  const handleReasoningChange = (newReasoning: ReasoningEffortLevel) => {
    setInternalReasoning(newReasoning);
    onReasoningLevelChange?.(newReasoning);
    onReasoningChange?.(newReasoning);
  };

  const handleTextChange = (e: ChangeEvent<HTMLTextAreaElement>) => {
    const value = e.target.value;
    onPromptChange?.(value);
    onDraftChange?.(value);

    // IconCheck for slash command trigger
    if (value.startsWith('/')) {
      setSlashPopoverOpen(true);
      setSlashQuery(value);
      onSlashTrigger?.(value);
    } else {
      if (slashPopoverOpen) {
        setSlashPopoverOpen(false);
      }
    }
  };

  const handleSendOrStop = () => {
    if (activeRunning) {
      onStop?.();
      return;
    }

    const trimmed = activePrompt.trim();
    if (!trimmed && attachments.length === 0) {
      return;
    }

    if (onSend) {
      onSend(trimmed, {
        mode: internalMode,
        model: internalModel,
        reasoning: internalReasoning,
        attachments,
      });
    }
    setSlashPopoverOpen(false);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    // Predictive suggestion acceptance via Tab key
    if (e.key === 'Tab' && ghostSuggestion) {
      e.preventDefault();
      acceptGhostSuggestion();
      return;
    }

    if (e.key === 'Escape' && ghostSuggestion) {
      e.preventDefault();
      setGhostSuggestion('');
      return;
    }
    // If slash popover is open and user presses navigation keys, let popover handle them
    if (slashPopoverOpen && (e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'Escape')) {
      if (e.key === 'Escape') {
        e.preventDefault();
        setSlashPopoverOpen(false);
      }
      return;
    }

    if (e.key === 'Enter') {
      if (slashPopoverOpen) {
        // Popover will handle selection
        return;
      }

      if (e.shiftKey) {
        // Shift+Enter inserts newline
        return;
      }

      if (e.ctrlKey || e.metaKey || !e.shiftKey) {
        e.preventDefault();
        handleSendOrStop();
      }
    }
  };

  const handleSlashSelect = (command: SlashCommandItem) => {
    setSlashPopoverOpen(false);
    onSlashCommand?.(command.command);

    // Handle standard commands locally if needed
    if (command.command === '/goal') {
      handleModeChange('goal');
      onPromptChange?.('');
      onDraftChange?.('');
    } else if (command.command === '/model') {
      // Cycle to next model
      const currentIndex = availableModels.findIndex((m) => m.id === internalModel);
      const nextModel = availableModels[(currentIndex + 1) % availableModels.length];
      if (nextModel) {
        handleModelChange(nextModel.id);
      }
      onPromptChange?.('');
      onDraftChange?.('');
    } else {
      // Clear draft slash prefix
      onPromptChange?.('');
      onDraftChange?.('');
    }

    textareaRef.current?.focus();
  };

  // Drag and drop handlers
  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isDraggingOver) {
      setIsDraggingOver(true);
    }
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingOver(false);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingOver(false);

    if (disabled || activeRunning) {
      return;
    }

    const files = e.dataTransfer.files;
    if (files && files.length > 0) {
      if (onAddAttachments) {
        onAddAttachments(files);
      } else if (onAddAttachment) {
        Array.from(files).forEach((file) => onAddAttachment(file));
      }
    }
  };

  const handleFileInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0) {
      if (onAddAttachments) {
        onAddAttachments(files);
      } else if (onAddAttachment) {
        Array.from(files).forEach((file) => onAddAttachment(file));
      }
    }
    // Reset file input value so same file can be re-added if desired
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const isSendDisabled =
    disabled || (!activeRunning && !activePrompt.trim() && attachments.length === 0);

  return (
    <div
      className={`zv-chat-composer bcc-compose zv-compose-dock ${
        isDraggingOver ? 'zv-compose-dock--dragover' : ''
      } ${activeRunning ? 'zv-compose-dock--running' : ''}`}
      data-testid="zv-chat-composer"
      data-active-mode={internalMode}
      data-active-run-state={activeRunning ? 'in-progress' : 'ready'}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {/* 1. Mode Switcher & Top Toolbar */}
      <div className="zv-composer__toolbar">
        <div
          className="zv-composer__mode-switcher"
          role="tablist"
          aria-label="Execution mode switcher"
        >
          <button
            type="button"
            role="tab"
            aria-selected={internalMode === 'chat'}
            className={`zv-mode-pill ${internalMode === 'chat' ? 'zv-mode-pill--active' : ''}`}
            data-mode="chat"
            onClick={() => handleModeChange('chat')}
            disabled={disabled}
          >
            <span className="zv-mode-pill__icon">
              <IconBolt className="zv-mode-pill__icon-svg" />
            </span>
            <span className="zv-mode-pill__label">IconMessage</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={internalMode === 'goal'}
            className={`zv-mode-pill ${internalMode === 'goal' ? 'zv-mode-pill--active' : ''}`}
            data-mode="goal"
            onClick={() => handleModeChange('goal')}
            disabled={disabled}
          >
            <span className="zv-mode-pill__icon">
              <IconTarget className="zv-mode-pill__icon-svg" />
            </span>
            <span className="zv-mode-pill__label">Goal</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={internalMode === 'swarm'}
            className={`zv-mode-pill ${internalMode === 'swarm' ? 'zv-mode-pill--active' : ''}`}
            data-mode="swarm"
            onClick={() => handleModeChange('swarm')}
            disabled={disabled}
          >
            <span className="zv-mode-pill__icon">
              <IconTools className="zv-mode-pill__icon-svg" />
            </span>
            <span className="zv-mode-pill__label">Swarm</span>
          </button>
        </div>

        <div className="zv-composer__selectors">
          {/* Model Catalog Selector */}
          <div className="zv-model-selector" title="Select model provider">
            <span className="zv-model-selector__icon">
              <IconBrain className="zv-model-selector__icon-svg" />
            </span>
            <select
              className="zv-model-selector__select"
              value={internalModel}
              onChange={(e) => handleModelChange(e.target.value)}
              disabled={disabled || activeRunning}
              aria-label="Select AI Model"
            >
              {availableModels.map((model) => (
                <option key={model.id} value={model.id}>
                  {model.label ?? model.name ?? model.id} ({model.provider ?? 'AI'})
                </option>
              ))}
            </select>
          </div>

          {/* Reasoning Effort Selector */}
          <div className="zv-reasoning-selector" title="Reasoning effort level">
            <span className="zv-badge zv-badge--reasoning">
              {internalReasoning.toUpperCase()}
            </span>
            <select
              className="zv-reasoning-selector__select"
              value={internalReasoning}
              onChange={(e) => handleReasoningChange(e.target.value as ReasoningEffortLevel)}
              disabled={disabled || activeRunning}
              aria-label="Reasoning Effort"
            >
              <option value="low">Reasoning: Low</option>
              <option value="medium">Reasoning: Medium</option>
              <option value="deep">Reasoning: Deep</option>
            </select>
          </div>
        </div>
      </div>

      {/* 2. File Attachment Chips */}
      {attachments.length > 0 ? (
        <div
          className="zv-composer__attachments chat-attachment-card"
          role="list"
          aria-label="Attached files"
        >
          {attachments.map((file) => {
            const rawSize = file.size ?? file.sizeBytes ?? 0;
            const FileIcon = getFileIcon(file.name, file.mimeType ?? file.type);
            return (
              <div
                key={file.id}
                className="zv-attachment-chip"
                role="listitem"
                title={`${file.name} (${formatBytes(rawSize)})`}
              >
                <span className="zv-attachment-chip__icon" aria-hidden="true">
                  <FileIcon className="zv-attachment-chip__icon-svg" />
                </span>
                <span className="zv-attachment-chip__name">{file.name}</span>
                <span className="zv-attachment-chip__size">{formatBytes(rawSize)}</span>
                {onRemoveAttachment && !disabled && !activeRunning ? (
                  <button
                    type="button"
                    className="zv-attachment-chip__remove"
                    onClick={() => onRemoveAttachment(file.id)}
                    aria-label={`Remove attachment ${file.name}`}
                  >
                    ✕
                  </button>
                ) : null}
              </div>
            );
          })}
        </div>
      ) : null}

      {/* 3. Docked Slash Popover */}
      <div className="zv-composer__popover-anchor">
        <ZavorthControlSlashPopover
          isOpen={slashPopoverOpen}
          filterText={slashQuery}
          onSelectCommand={handleSlashSelect}
          onClose={() => setSlashPopoverOpen(false)}
          customCommands={customCommands}
        />
      </div>

      {/* 4. Main Multiline Input Frame */}
      <div className="zv-compose__input-frame bcc-compose__input-frame">
        {ghostSuggestion && (
          <div className="zv-ghost-overlay" aria-hidden="true">
            <span style={{ visibility: 'hidden' }}>{activePrompt}</span>
            <span className="zv-ghost-completion">
              {activePrompt.endsWith(' ') ? '' : ' '}{ghostSuggestion.trimStart()}
            </span>
            <span
              className="zv-tab-badge"
              onClick={acceptGhostSuggestion}
              title="Click or press Tab to complete"
            >
              Tab ⇥
            </span>
          </div>
        )}
        <textarea
          ref={textareaRef}
          className="zv-composer__textarea"
          value={activePrompt}
          placeholder={resolvedPlaceholder}
          disabled={disabled}
          onChange={handleTextChange}
          onKeyDown={handleKeyDown}
          rows={1}
          aria-label="IconMessage prompt input"
        />
      </div>

      {/* 5. Bottom Action Bar */}
      <div className="zv-composer__footer">
        <div className="zv-composer__footer-left">
          {/* File Attachment Trigger */}
          <input
            ref={fileInputRef}
            type="file"
            multiple
            style={{ display: 'none' }}
            onChange={handleFileInputChange}
            aria-hidden="true"
          />
          <button
            type="button"
            className="zv-btn zv-btn--ghost zv-btn--attach"
            onClick={() => fileInputRef.current?.click()}
            disabled={disabled || activeRunning}
            title="Attach files (or drag and drop)"
            aria-label="Attach files"
          >
            <IconPaperclip className="zv-composer__attach-icon" />
            Attach
          </button>

          {/* Token Counter Estimate */}
          <span
            className={`zv-composer__token-counter ${
              calculatedTokens > maxTokens ? 'zv-composer__token-counter--overflow' : ''
            }`}
            title={`Estimated prompt tokens (${calculatedTokens} / ${maxTokens})`}
          >
            {calculatedTokens} tokens
          </span>
        </div>

        <div className="zv-composer__footer-right">
          {/* Morphing Send / Stop Button */}
          <button
            type="button"
            className={`zv-btn ${
              activeRunning
                ? 'zv-btn--danger zv-btn--stop'
                : 'zv-btn--primary zv-btn--send'
            }`}
            disabled={isSendDisabled}
            onClick={handleSendOrStop}
            data-state={activeRunning ? 'running' : 'idle'}
            aria-label={activeRunning ? 'Stop execution' : 'Send message'}
          >
            {activeRunning ? (
              <>
                <span className="zv-btn__stop-square">■</span>
                <span>Stop</span>
              </>
            ) : (
              <>
                <span className="zv-btn__send-icon">▲</span>
                <span>Send</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
