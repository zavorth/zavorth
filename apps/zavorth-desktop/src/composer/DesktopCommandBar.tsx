import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent, type ClipboardEvent } from 'react';
import { AlertCircle, ArrowUp, Check, ChevronDown, Folder, Mic, Phone, Plus, Search, Send, Shield, Sliders, Stop, X } from '../icons';
import type { ModelOption } from '../modelCatalog';
import type { DesktopWorkspaceScope } from '../workspaceScopes';
import { browseHistoryBack, browseHistoryForward, pushToHistory } from '../store/composer';
import { ModelPickerDialog } from '../components/ModelPickerDialog';
import { AtCompletions } from '../components/AtCompletions';
import { t } from '../i18n';
import { canSubmitNow, type QueuedPrompt } from './composerQueue';
import { clearDraft, getDraft, saveDraft } from './composerDrafts';
import { ComposerStatusStack } from './ComposerStatusStack';
import { ContextMeterBar } from './ContextMeterBar';
import { ComposerQueuePanel } from './ComposerQueuePanel';
import { ComposerAttachments } from './ComposerAttachments';
import { EffortSlider } from './EffortSlider';
import { appendMentionTrigger } from './attachmentRefs';
import { EFFORT_ORDER, type EffortValue } from './modelPickerLogic';

function effortOptionsForLocale(): Array<{ value: EffortValue; label: string }> {
  // Resolved per render (four items) so language switches apply instantly.
  return EFFORT_ORDER.map((value: EffortValue) => ({
    value,
    label: t(`effort.${value}`),
  }));
}

function storageOrNull(): Storage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

export function DesktopCommandBar(props: {
  busy: boolean;
  effort: string;
  modelOptions: ModelOption[];
  selectedModel: string;
  value: string;
  workspaceScope: DesktopWorkspaceScope;
  workspaceScopes: DesktopWorkspaceScope[];
  onAttach?(): void;
  onChange(value: string): void;
  onEffort(value: string): void;
  onModel(value: string): void;
  onProviderSetup(): void;
  onStop(): void;
  onSubmit(value?: string): void | Promise<void>;
  onVoice?(): void;
  voiceListening?: boolean;
  /** Full duplex voice call (agent path) */
  onVoiceCall?(): void;
  voiceCallActive?: boolean;
  voiceCallPhase?: string | null;
  voiceCallRms?: number;
  voiceCallStatusLabel?: string | null;
  onWorkspaceFolder(): void | Promise<void>;
  onWorkspaceScope(value: string): void;
  onWorkspaceScopeRemove?(value: string): void | Promise<void>;
  trustedOperator?: boolean;
  onToggleTrustedOperator?(): void;
  /** Context meter + status */
  messages?: Array<{ content?: string }>;
  pendingApprovals?: number;
  activeToolCount?: number;
  streamingAssistant?: boolean;
  lastError?: string | null;
  justCompleted?: boolean;
  /** Queue when agent is busy */
  queue?: QueuedPrompt[];
  onQueuePrompt?(text: string): void;
  onQueueRemove?(id: string): void;
  onQueueClear?(): void;
  /** Per-session drafts */
  sessionId?: string;
}) {
  const [modelOpen, setModelOpen] = useState(false);
  const [effortOpen, setEffortOpen] = useState(false);
  const [workspaceOpen, setWorkspaceOpen] = useState(false);
  const [workspaceSearch, setWorkspaceSearch] = useState('');
  const [permissionOpen, setPermissionOpen] = useState(false);
  const [permissionMode, setPermissionMode] = useState<'readonly' | 'workspace' | 'full'>(() => {
    return props.trustedOperator ? 'full' : 'workspace';
  });
  const [activeSubmenuFamily, setActiveSubmenuFamily] = useState<string | null>(null);
  const modelMenuRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const workspaceMenuRef = useRef<HTMLDivElement>(null);
  const permissionMenuRef = useRef<HTMLDivElement>(null);
  const lastSessionIdRef = useRef<string | undefined>(undefined);
  const skipDraftSaveRef = useRef(false);

  const messages = props.messages ?? [];
  const pendingApprovals = props.pendingApprovals ?? 0;
  const queue = props.queue ?? [];

  const activeModel = useMemo(() => {
    return (props.modelOptions || []).find(model => model.id === props.selectedModel) || props.modelOptions?.[0];
  }, [props.modelOptions, props.selectedModel]);
  const effortOptions = effortOptionsForLocale();
  const activeEffort = effortOptions.find(option => option.value === props.effort) || effortOptions[1];
  const effortAria = t('effort.aria').replace('{effort}', activeEffort.label);
  const modelFamilies = useMemo(() => {
    const groups = new Map<string, ModelOption[]>();
    for (const model of props.modelOptions || []) {
      groups.set(model.family, [...(groups.get(model.family) || []), model]);
    }
    return Array.from(groups.entries());
  }, [props.modelOptions]);

  // Sync permissionMode when trustedOperator prop changes
  useEffect(() => {
    if (props.trustedOperator) {
      setPermissionMode('full');
    } else if (permissionMode === 'full') {
      setPermissionMode('workspace');
    }
  }, [props.trustedOperator]);

  // Auto-expand textarea smoothly
  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = '28px';
      const nextHeight = Math.min(Math.max(textareaRef.current.scrollHeight, 28), 160);
      textareaRef.current.style.height = `${nextHeight}px`;
    }
  }, [props.value]);

  // Load draft when session changes
  useEffect(() => {
    const sid = props.sessionId ? String(props.sessionId).trim() : '';
    if (!sid) {
      lastSessionIdRef.current = undefined;
      return;
    }
    if (lastSessionIdRef.current === sid) return;
    lastSessionIdRef.current = sid;
    const draft = getDraft(storageOrNull(), sid);
    skipDraftSaveRef.current = true;
    props.onChange(draft);
  }, [props.sessionId, props.onChange]);

  useEffect(() => {
    if (!modelOpen && !effortOpen && !workspaceOpen && !permissionOpen) {
      return;
    }

    function close(event: MouseEvent) {
      const target = event.target as Node;
      if (!modelMenuRef.current?.contains(target)) {
        setModelOpen(false);
        setEffortOpen(false);
      }
      if (!workspaceMenuRef.current?.contains(target)) {
        setWorkspaceOpen(false);
      }
      if (!permissionMenuRef.current?.contains(target)) {
        setPermissionOpen(false);
      }
    }

    function closeOnEscape(event: globalThis.KeyboardEvent) {
      if (event.key === 'Escape') {
        setModelOpen(false);
        setEffortOpen(false);
        setWorkspaceOpen(false);
        setPermissionOpen(false);
      }
    }

    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', closeOnEscape);

    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [modelOpen, effortOpen, workspaceOpen, permissionOpen]);

  function handleChange(next: string) {
    props.onChange(next);
    if (skipDraftSaveRef.current) {
      skipDraftSaveRef.current = false;
      return;
    }
    const sid = props.sessionId ? String(props.sessionId).trim() : '';
    if (sid) {
      saveDraft(storageOrNull(), sid, next);
    }
  }

  function clearDraftForSession() {
    const sid = props.sessionId ? String(props.sessionId).trim() : '';
    if (sid) {
      clearDraft(storageOrNull(), sid);
    }
  }

  function trySendOrQueue() {
    const value = props.value.trim();
    if (!value) return;

    if (props.busy) {
      if (!props.onQueuePrompt) return;
      const mode = canSubmitNow(true, queue.length);
      if (mode === 'blocked') return;
      pushToHistory(value);
      props.onQueuePrompt(value);
      skipDraftSaveRef.current = true;
      props.onChange('');
      clearDraftForSession();
      return;
    }

    pushToHistory(value);
    clearDraftForSession();
    void props.onSubmit(value);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    trySendOrQueue();
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    const nativeEvent = event.nativeEvent as unknown as { isComposing?: boolean };
    if (nativeEvent.isComposing) {
      return;
    }
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      trySendOrQueue();
    }
    if (event.key === 'ArrowUp' && event.currentTarget.selectionStart === 0) {
      const prev = browseHistoryBack();
      if (prev !== null) {
        event.preventDefault();
        handleChange(prev);
      }
    }
    if (event.key === 'ArrowDown' && event.currentTarget.selectionStart === props.value.length) {
      const next = browseHistoryForward();
      if (next !== null) {
        event.preventDefault();
        handleChange(next);
      }
    }
  }

  function insertMentionTrigger() {
    const next = appendMentionTrigger(props.value);
    handleChange(next);
    requestAnimationFrame(() => {
      const element = textareaRef.current;
      if (!element) return;
      element.focus();
      element.selectionStart = next.length;
      element.selectionEnd = next.length;
    });
  }

  function onPaste(event: ClipboardEvent<HTMLTextAreaElement>) {
    const items = event.clipboardData?.items;
    if (!items) return;

    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (item.type.indexOf('image') !== -1) {
        event.preventDefault();
        const file = item.getAsFile();
        if (!file) continue;

        const reader = new FileReader();
        reader.onload = (e) => {
          const dataUrl = e.target?.result as string;
          if (dataUrl) {
            const currentInput = props.value;
            const newRef = `@image:"${dataUrl}"`;
            handleChange(currentInput ? `${currentInput} ${newRef}` : newRef);
          }
        };
        reader.readAsDataURL(file);
      }
    }
  }

  const canSend = props.value.trim().length > 0;

  const toggleWorkspaceMenu = () => {
    setWorkspaceOpen((prev) => {
      if (!prev) setWorkspaceSearch('');
      return !prev;
    });
  };

  const folderScopes = useMemo(() => {
    return props.workspaceScopes.filter((scope) => scope.kind === 'folder');
  }, [props.workspaceScopes]);

  const filteredWorkspaces = useMemo(() => {
    if (!workspaceSearch.trim()) return folderScopes;
    const q = workspaceSearch.toLowerCase().trim();
    return folderScopes.filter((scope) =>
      (scope.shortLabel || scope.label).toLowerCase().includes(q) ||
      (scope.path || '').toLowerCase().includes(q),
    );
  }, [folderScopes, workspaceSearch]);

  const hasSelectedFolder =
    props.workspaceScope.kind === 'folder' &&
    Boolean(props.workspaceScope.path || props.workspaceScope.label);

  const projectBarLabel = hasSelectedFolder
    ? (props.workspaceScope.shortLabel || props.workspaceScope.label)
    : (folderScopes[0]?.shortLabel || folderScopes[0]?.label || t('composer.selectProject'));

  return (
    <form className="zvd-composer-shell" onSubmit={submit} aria-label="Chat composer">
      <ComposerStatusStack
        busy={props.busy}
        pendingApprovals={pendingApprovals}
        activeToolCount={props.activeToolCount}
        streamingAssistant={props.streamingAssistant}
        lastError={props.lastError}
        justCompleted={props.justCompleted}
      />

      <ComposerQueuePanel
        queue={queue}
        onRemove={id => props.onQueueRemove?.(id)}
        onClear={() => props.onQueueClear?.()}
      />

      <AtCompletions
        value={props.value}
        onChange={handleChange}
        textareaRef={textareaRef}
        workspacePath={props.workspaceScope.path}
        workspaceId={props.workspaceScope.id}
      />

      <div className="zvd-composer-project-bar">
        <div className="zvd-composer-project-anchor" ref={workspaceMenuRef}>
          <button
            type="button"
            className="zvd-composer-project-btn"
            aria-expanded={workspaceOpen}
            aria-haspopup="menu"
            onClick={toggleWorkspaceMenu}
            title={props.workspaceScope.path || projectBarLabel}
          >
            <Folder aria-hidden="true" size={13} stroke={1.8} />
            <span className="zvd-composer-project-name">{projectBarLabel}</span>
            <ChevronDown aria-hidden="true" size={11} stroke={2} className="zvd-composer-project-caret" />
          </button>

          {workspaceOpen && (
            <div className="zvd-workspace-popover" role="menu">
              {folderScopes.length > 0 && (
                <div className="zvd-workspace-popover-search">
                  <Search aria-hidden="true" size={13} stroke={2} />
                  <input
                    type="text"
                    value={workspaceSearch}
                    onChange={(e) => setWorkspaceSearch(e.target.value)}
                    placeholder={t('composer.searchProjects')}
                    aria-label={t('composer.searchProjects')}
                    autoFocus
                    autoComplete="off"
                    spellCheck={false}
                  />
                </div>
              )}

              {folderScopes.length > 0 && (
                <div className="zvd-workspace-popover-list">
                  {filteredWorkspaces.map((scope) => {
                    const isActive = props.workspaceScope.id === scope.id;
                    const scopeLabel = scope.shortLabel || scope.label;
                    return (
                      <div
                        key={scope.id}
                        className={`zvd-workspace-scope-row ${isActive ? 'is-active' : ''}`}
                        onClick={() => {
                          props.onWorkspaceScope(scope.id);
                          setWorkspaceOpen(false);
                        }}
                        role="menuitem"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            props.onWorkspaceScope(scope.id);
                            setWorkspaceOpen(false);
                          }
                        }}
                      >
                        <Folder aria-hidden="true" size={14} stroke={1.75} className="zvd-workspace-row-icon" />
                        <span className="zvd-workspace-row-label" title={scope.path || scopeLabel}>
                          {scopeLabel}
                        </span>
                        {isActive && (
                          <Check aria-hidden="true" size={13} stroke={2.4} className="zvd-workspace-row-check" />
                        )}
                        {props.onWorkspaceScopeRemove && (
                          <button
                            type="button"
                            className="zvd-workspace-remove-btn"
                            title={t('composer.removeWorkspace')}
                            aria-label={`${t('composer.removeWorkspace')}: ${scopeLabel}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              void props.onWorkspaceScopeRemove?.(scope.id);
                            }}
                          >
                            <X aria-hidden="true" size={11} stroke={2.2} />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="zvd-workspace-popover-divider" />

              <div className="zvd-workspace-popover-actions">
                <button
                  type="button"
                  className="zvd-workspace-action-btn"
                  onClick={() => {
                    setWorkspaceOpen(false);
                    void props.onWorkspaceFolder();
                  }}
                >
                  <Plus aria-hidden="true" size={14} stroke={2} />
                  <span>{t('composer.newProject')}</span>
                </button>

                <button
                  type="button"
                  className={`zvd-workspace-action-btn ${props.workspaceScope.kind === 'chat' ? 'is-active' : ''}`}
                  onClick={() => {
                    const chatScope = props.workspaceScopes.find((s) => s.kind === 'chat') || props.workspaceScopes[0];
                    if (chatScope) {
                      props.onWorkspaceScope(chatScope.id);
                    }
                    setWorkspaceOpen(false);
                  }}
                >
                  <X aria-hidden="true" size={13} stroke={2} />
                  <span>{t('composer.workWithoutProject')}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      <ComposerAttachments value={props.value} onChange={handleChange} />

      <textarea
        ref={textareaRef}
        value={props.value}
        onChange={event => handleChange(event.target.value)}
        placeholder={t('composer.placeholder')}
        rows={1}
        onKeyDown={onKeyDown}
        onPaste={onPaste}
      />

      <div className="zvd-composer-bottom-row">
        <div className="zvd-composer-controls-left">
          <button
            type="button"
            className="zvd-composer-icon-btn"
            aria-label={t('composer.attachContext')}
            title={t('composer.attachContext')}
            onClick={() => {
              if (props.onAttach) {
                props.onAttach();
                return;
              }
              insertMentionTrigger();
            }}
          >
            <Plus aria-hidden="true" size={16} stroke={2} />
          </button>

            <div className="zvd-composer-permission-wrap" ref={permissionMenuRef}>
              <button
                type="button"
                className={`zvd-composer-permission-badge ${props.trustedOperator ? 'is-trusted' : ''}`}
                aria-label={`${t('composer.executionMode')}${props.trustedOperator ? ` — ${t('trust.operator.on')}` : ''}`}
                aria-expanded={permissionOpen}
                onClick={() => setPermissionOpen(v => !v)}
              >
                {props.trustedOperator ? (
                  <AlertCircle aria-hidden="true" size={13} stroke={2.2} />
                ) : (
                  <Shield aria-hidden="true" size={13} stroke={2} />
                )}
                <span>
                  {props.trustedOperator
                    ? t('trust.operator.on')
                    : permissionMode === 'workspace'
                      ? t('composer.workspaceMode')
                      : t('composer.readOnlyMode')}
                </span>
              </button>

              {permissionOpen && (
                <div className="zvd-workspace-popover zvd-permission-popover" role="menu">
                  <button
                    type="button"
                    className={!props.trustedOperator && permissionMode === 'readonly' ? 'is-active' : ''}
                    onClick={() => {
                      if (props.trustedOperator) props.onToggleTrustedOperator?.();
                      setPermissionMode('readonly');
                      setPermissionOpen(false);
                    }}
                  >
                    <Check aria-hidden="true" size={15} stroke={2} style={{ opacity: !props.trustedOperator && permissionMode === 'readonly' ? 1 : 0 }} />
                    <div className="zvd-popover-text">
                      <span>{t('composer.readOnlyMode')}</span>
                      <small>{t('trust.operator.risk.manual')}</small>
                    </div>
                  </button>

                  <button
                    type="button"
                    className={!props.trustedOperator && permissionMode === 'workspace' ? 'is-active' : ''}
                    onClick={() => {
                      if (props.trustedOperator) props.onToggleTrustedOperator?.();
                      setPermissionMode('workspace');
                      setPermissionOpen(false);
                    }}
                  >
                    <Check aria-hidden="true" size={15} stroke={2} style={{ opacity: !props.trustedOperator && permissionMode === 'workspace' ? 1 : 0 }} />
                    <div className="zvd-popover-text">
                      <span>{t('composer.workspaceMode')}</span>
                      <small>{t('composer.contextTag')}</small>
                    </div>
                  </button>

                  <button
                    type="button"
                    className={props.trustedOperator ? 'is-active' : ''}
                    onClick={() => {
                      if (!props.trustedOperator) props.onToggleTrustedOperator?.();
                      setPermissionMode('full');
                      setPermissionOpen(false);
                    }}
                  >
                    <Check aria-hidden="true" size={15} stroke={2} style={{ opacity: props.trustedOperator ? 1 : 0 }} />
                    <div className="zvd-popover-text">
                      <span>{t('trust.operator.on')}</span>
                      <small>{t('trust.operator.risk.low_auto')}</small>
                    </div>
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="zvd-composer-controls-right">
            <div className="zvd-model-menu-wrap" ref={modelMenuRef}>
              <button
                type="button"
                className="zvd-model-trigger"
                aria-label={t('composer.modelSelectorAria').replace('{model}', activeModel?.label || 'Zavorth Core').replace('{effort}', activeEffort.label)}
                aria-expanded={modelOpen}
                aria-haspopup="menu"
                onClick={() => {
                  setEffortOpen(false);
                  setModelOpen(value => !value);
                }}
              >
                <span className="zvd-model-name">{activeModel?.label || 'Zavorth Core'}</span>
                <ChevronDown aria-hidden="true" className="zvd-chevron" size={11} stroke={2} />
              </button>
              <button
                type="button"
                className="zvd-effort-trigger"
                aria-label={effortAria}
                aria-expanded={effortOpen}
                aria-haspopup="dialog"
                onClick={() => {
                  setModelOpen(false);
                  setEffortOpen(value => !value);
                }}
              >
                <small>{activeEffort.label}</small>
                <ChevronDown aria-hidden="true" className="zvd-chevron" size={10} stroke={2} />
              </button>

              <ModelPickerDialog
                isOpen={modelOpen}
                onClose={() => setModelOpen(false)}
                modelOptions={props.modelOptions}
                selectedModel={props.selectedModel}
                onSelectModel={props.onModel}
                onProviderSetup={props.onProviderSetup}
              />
              <EffortSlider
                open={effortOpen}
                effort={props.effort}
                modelLabel={activeModel?.label || 'Zavorth Core'}
                onSelect={(value) => props.onEffort(value)}
                onClose={() => setEffortOpen(false)}
              />
            </div>

            <button
              type="button"
              className={`zvd-composer-icon-btn ${props.voiceListening ? 'is-listening' : ''}`}
              aria-label={props.voiceListening ? t('composer.voiceStop') : t('composer.voice')}
              title={props.voiceListening ? t('composer.voiceStop') : t('composer.voice')}
              aria-pressed={Boolean(props.voiceListening)}
              onClick={props.onVoice}
            >
              <Mic aria-hidden="true" size={15} stroke={1.8} />
            </button>

            <button
              type={props.busy ? 'button' : 'submit'}
              onClick={props.busy ? props.onStop : undefined}
              disabled={!props.busy && !canSend}
              className={`zvd-composer-send-btn ${props.busy ? 'is-busy' : canSend ? 'is-ready' : 'is-empty'}`}
              aria-label={props.busy ? t('composer.stop') : t('composer.send')}
              title={props.busy ? t('composer.stop') : t('composer.send')}
            >
              {props.busy ? <Stop aria-hidden="true" size={12} stroke={2.5} /> : <ArrowUp aria-hidden="true" size={15} stroke={2.5} />}
            </button>
          </div>
        </div>
      </form>
  );
}
