import React, { useEffect, useRef, useState } from 'react';
import { Icon } from '../../icons';
import { useTranslator } from '../../i18n/react';
import type { SentinelMood } from '../geometry/IslandGeometry';
import type { FloatingSurfaceState } from '../types';

export type CompanionPhase = 'composer' | 'listening' | 'thinking' | 'response';

export interface CompanionAttachmentItem {
  readonly id: string;
  readonly name: string;
  readonly thumbnailDataUrl?: string;
  readonly byteSize?: number;
  readonly mimeType?: string;
  readonly dataUrl?: string;
  readonly captureId?: string;
  readonly kind?: 'image' | 'audio' | 'video' | 'file';
  readonly durationMs?: number;
  readonly width?: number;
  readonly height?: number;
}

export interface CompanionSurfaceProps {
  readonly state: FloatingSurfaceState;
  readonly phase?: CompanionPhase;
  readonly mood?: SentinelMood;
  readonly message?: string;
  readonly responseText?: string;
  readonly transcriptText?: string;
  readonly isStreaming?: boolean;
  readonly isVoiceMuted?: boolean;
  readonly attachments?: readonly CompanionAttachmentItem[];
  readonly errorText?: string | null;
  readonly reducedMotion?: boolean;
  readonly onSubmit?: (payload: {
    readonly text: string;
    readonly attachments: readonly CompanionAttachmentItem[];
  }) => void;
  readonly onCaptureScreen?: () => void;
  readonly onAttachFiles?: (files: FileList) => void;
  readonly onRemoveAttachment?: (id: string) => void;
  readonly onToggleVoice?: () => void;
  readonly onToggleMute?: (muted: boolean) => void;
  readonly onCancelThinking?: () => void;
  readonly onReplyPhase?: () => void;
  readonly onDismiss?: () => void;
  readonly className?: string;
}

export const CompanionSurface: React.FC<CompanionSurfaceProps> = ({
  state,
  phase = 'composer',
  mood = 'idle',
  message,
  responseText,
  transcriptText,
  isStreaming = false,
  isVoiceMuted = false,
  attachments = [],
  errorText = null,
  reducedMotion = false,
  onSubmit,
  onCaptureScreen,
  onAttachFiles,
  onRemoveAttachment,
  onToggleVoice,
  onToggleMute,
  onCancelThinking,
  onReplyPhase,
  onDismiss,
  className = '',
}) => {
  const t = useTranslator();
  const [draft, setDraft] = useState('');
  const [attachMenuOpen, setAttachMenuOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (state !== 'hidden' && phase === 'composer') {
      inputRef.current?.focus();
    }
  }, [phase, state]);

  if (state === 'hidden') {
    return null;
  }

  const activeResponse = responseText || message || t('companion.defaultMessage');
  const transitionStyle = reducedMotion ? 'none' : 'opacity 160ms ease, transform 160ms ease';
  const canSubmit = Boolean(draft.trim()) || attachments.length > 0;
  const hasAttachmentsOrError = attachments.length > 0 || Boolean(errorText);

  const submitPrompt = () => {
    if (!canSubmit) return;
    onSubmit?.({ text: draft.trim(), attachments });
    setDraft('');
    setAttachMenuOpen(false);
  };

  const handleCopy = () => {
    if (!activeResponse || typeof navigator === 'undefined' || !navigator.clipboard) return;
    void navigator.clipboard.writeText(activeResponse).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    });
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      if (attachMenuOpen) {
        setAttachMenuOpen(false);
      } else {
        onDismiss?.();
      }
      return;
    }
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      submitPrompt();
    }
  };

  return (
    <div
      data-testid="floating-surface-companion"
      data-surface-state={state}
      data-phase={phase}
      data-mood={mood}
      style={{
        width: phase === 'thinking' || phase === 'listening' ? '340px' : '540px',
        maxWidth: 'calc(100vw - 16px)',
        transition: transitionStyle,
      }}
      className={`relative flex flex-col gap-2 select-none ${className}`}
    >
      {phase === 'thinking' && (
        <div
          className="zv-companion-glass zv-companion-glass--pill"
          style={{
            padding: '9px 14px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
            <div className="zv-voice-bars" aria-hidden="true">
              <span className={`zv-voice-bar ${reducedMotion ? '' : 'zv-voice-bar--2'}`} />
              <span className={`zv-voice-bar ${reducedMotion ? '' : 'zv-voice-bar--4'}`} />
            </div>
            <span
              style={{
                fontSize: '12.5px',
                fontWeight: 500,
                color: 'var(--zv-specific-glass-bar)',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {t('companion.thinking')}
            </span>
          </div>
          <button
            type="button"
            data-testid="companion-cancel-thinking"
            onClick={onCancelThinking ?? onDismiss}
            aria-label={t('action.cancel')}
            title={t('action.cancel')}
            style={{
              width: '22px',
              height: '22px',
              borderRadius: '9999px',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              background: 'var(--zv-specific-capsule-hover)',
              color: 'var(--zv-specific-capsule-foreground)',
              border: 0,
              cursor: 'pointer',
              flexShrink: 0,
            }}
          >
            <Icon name="chrome.x" size={11} />
          </button>
        </div>
      )}

      {phase === 'listening' && (
        <div
          className="zv-companion-glass zv-companion-glass--pill"
          style={{
            padding: '9px 14px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '10px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0, flex: 1 }}>
            <div className="zv-voice-bars" aria-hidden="true">
              <span className={`zv-voice-bar ${reducedMotion ? '' : 'zv-voice-bar--1'}`} />
              <span className={`zv-voice-bar ${reducedMotion ? '' : 'zv-voice-bar--2'}`} />
              <span className={`zv-voice-bar ${reducedMotion ? '' : 'zv-voice-bar--3'}`} />
              <span className={`zv-voice-bar ${reducedMotion ? '' : 'zv-voice-bar--4'}`} />
            </div>
            <div className="zv-transcript-mask" style={{ minWidth: 0, flex: 1, overflow: 'hidden', whiteSpace: 'nowrap' }}>
              <span style={{ fontSize: '12.5px', fontWeight: 500 }}>
                {transcriptText || t('companion.listening')}
              </span>
            </div>
          </div>
          <button
            type="button"
            data-testid="companion-voice-stop"
            onClick={onToggleVoice}
            aria-label={t('action.cancel')}
            title={t('action.cancel')}
            className="zv-companion-stop"
            style={{
              width: '24px',
              height: '24px',
              borderRadius: '9999px',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              border: 0,
              cursor: 'pointer',
              flexShrink: 0,
            }}
          >
            <Icon name="chrome.x" size={12} />
          </button>
        </div>
      )}

      {phase === 'response' && (
        <div
          className="zv-companion-glass zv-companion-glass--card"
          style={{
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              padding: '10px 14px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              borderBottom: '1px solid var(--zv-specific-glass-divider)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
              <div className="zv-voice-bars" aria-hidden="true">
                <span className={`zv-voice-bar ${isStreaming && !reducedMotion ? 'zv-voice-bar--1' : ''}`} />
                <span className={`zv-voice-bar ${isStreaming && !reducedMotion ? 'zv-voice-bar--3' : ''}`} />
                <span className={`zv-voice-bar ${isStreaming && !reducedMotion ? 'zv-voice-bar--2' : ''}`} />
              </div>
              <span style={{ fontSize: '12px', fontWeight: 600 }}>
                {isStreaming ? t('companion.thinking') : t('companion.title')}
              </span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexShrink: 0 }}>
              {onToggleMute && (
                <button
                  type="button"
                  data-testid="companion-mute-toggle"
                  onClick={() => onToggleMute(!isVoiceMuted)}
                  title={isVoiceMuted ? t('companion.unmute') : t('companion.mute')}
                  aria-label={isVoiceMuted ? t('companion.unmute') : t('companion.mute')}
                  style={{
                    color: 'var(--zv-specific-capsule-muted)',
                    background: 'transparent',
                    border: 0,
                    padding: '4px 6px',
                    borderRadius: '6px',
                    cursor: 'pointer',
                  }}
                >
                  <Icon name={isVoiceMuted ? 'chrome.volume-off' : 'chrome.volume'} size={13} />
                </button>
              )}
              {onDismiss && (
                <button
                  type="button"
                  data-testid="companion-dismiss"
                  onClick={onDismiss}
                  aria-label={t('action.close')}
                  style={{
                    color: 'var(--zv-specific-capsule-muted)',
                    background: 'transparent',
                    border: 0,
                    padding: '4px 6px',
                    borderRadius: '6px',
                    cursor: 'pointer',
                  }}
                >
                  <Icon name="chrome.x" size={13} />
                </button>
              )}
            </div>
          </div>

          <div
            data-testid="companion-response-body"
            className="select-text"
            style={{
              padding: '12px 14px',
              fontSize: '13px',
              lineHeight: 1.6,
              maxHeight: '210px',
              overflowY: 'auto',
              whiteSpace: 'pre-wrap',
            }}
          >
            {activeResponse}
          </div>

          <div
            style={{
              padding: '8px 14px',
              borderTop: '1px solid var(--zv-specific-glass-divider)',
              color: 'var(--zv-specific-capsule-muted)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '8px',
              fontSize: '11px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <button
                type="button"
                data-testid="companion-reply-button"
                onClick={onReplyPhase}
                style={{
                  background: 'transparent',
                  border: 0,
                  padding: 0,
                  color: 'inherit',
                  cursor: 'pointer',
                }}
              >
                {t('companion.enterReply')}
              </button>
              <span style={{ opacity: 0.7 }}>{t('companion.escDismiss')}</span>
            </div>
            <button
              type="button"
              data-testid="companion-copy-response"
              onClick={handleCopy}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px',
                padding: '3px 8px',
                borderRadius: '6px',
                border: '1px solid var(--zv-specific-capsule-border)',
                background: 'var(--zv-specific-capsule-hover)',
                color: 'var(--zv-specific-capsule-foreground)',
                cursor: 'pointer',
                fontSize: '11px',
              }}
            >
              <Icon name={copied ? 'chrome.check' : 'chrome.copy'} size={12} />
              <span>{copied ? t('action.copied') : t('chat.bubble.copyResponse')}</span>
            </button>
          </div>
        </div>
      )}

      {phase === 'composer' && (
        <div
          className={`zv-companion-glass ${hasAttachmentsOrError ? 'zv-companion-glass--card' : 'zv-companion-glass--pill'}`}
          style={{
            padding: '7px 12px',
            display: 'flex',
            flexDirection: 'column',
            gap: '6px',
          }}
        >
          {hasAttachmentsOrError && (
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '6px', paddingTop: '2px' }}>
              {attachments.map((item) => (
                <div
                  key={item.id}
                  data-testid={`companion-attachment-${item.id}`}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    padding: '3px 8px',
                    borderRadius: '8px',
                    border: '1px solid var(--zv-specific-capsule-border)',
                    background: 'var(--zv-specific-capsule-sunken)',
                    fontSize: '11px',
                  }}
                >
                  {item.thumbnailDataUrl ? (
                    <img
                      src={item.thumbnailDataUrl}
                      alt={item.name}
                      style={{ width: '16px', height: '16px', borderRadius: '4px', objectFit: 'cover' }}
                    />
                  ) : (
                    <Icon name="chrome.photo" size={12} />
                  )}
                  <span style={{ maxWidth: '140px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {item.name}
                  </span>
                  {onRemoveAttachment && (
                    <button
                      type="button"
                      onClick={() => onRemoveAttachment(item.id)}
                      aria-label={t('action.close')}
                      style={{
                        background: 'transparent',
                        border: 0,
                        padding: 0,
                        color: 'var(--zv-specific-capsule-muted)',
                        cursor: 'pointer',
                      }}
                    >
                      <Icon name="chrome.x" size={11} />
                    </button>
                  )}
                </div>
              ))}
              {errorText && (
                <span style={{ fontSize: '11px', color: 'var(--zv-alias-text-danger)' }}>{errorText}</span>
              )}
            </div>
          )}

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <div style={{ position: 'relative', flexShrink: 0 }}>
              <button
                type="button"
                data-testid="companion-attach-trigger"
                onClick={() => setAttachMenuOpen((prev) => !prev)}
                aria-expanded={attachMenuOpen}
                aria-label={t('companion.attachImage')}
                style={{
                  width: '28px',
                  height: '28px',
                  borderRadius: '9999px',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  background: 'var(--zv-specific-capsule-hover)',
                  color: 'var(--zv-specific-capsule-muted)',
                  border: 0,
                  cursor: 'pointer',
                }}
              >
                <Icon name="chrome.plus" size={15} />
              </button>

              {attachMenuOpen && (
                <div
                  role="menu"
                  className="zv-companion-glass zv-companion-glass--card"
                  style={{
                    position: 'absolute',
                    bottom: '38px',
                    left: 0,
                    minWidth: '180px',
                    padding: '4px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '2px',
                    zIndex: 20,
                  }}
                >
                  <button
                    type="button"
                    role="menuitem"
                    data-testid="companion-capture-screen"
                    onClick={() => {
                      setAttachMenuOpen(false);
                      onCaptureScreen?.();
                    }}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      padding: '6px 10px',
                      borderRadius: '8px',
                      fontSize: '12px',
                      background: 'transparent',
                      border: 0,
                      color: 'inherit',
                      textAlign: 'left',
                      cursor: 'pointer',
                    }}
                  >
                    <Icon name="chrome.device-desktop" size={14} />
                    <span>{t('companion.attachScreen')}</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    data-testid="companion-attach-file"
                    onClick={() => {
                      setAttachMenuOpen(false);
                      fileInputRef.current?.click();
                    }}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      padding: '6px 10px',
                      borderRadius: '8px',
                      fontSize: '12px',
                      background: 'transparent',
                      border: 0,
                      color: 'inherit',
                      textAlign: 'left',
                      cursor: 'pointer',
                    }}
                  >
                    <Icon name="chrome.photo" size={14} />
                    <span>{t('companion.attachImage')}</span>
                  </button>
                </div>
              )}

              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={(event) => {
                  if (event.target.files && event.target.files.length > 0) {
                    onAttachFiles?.(event.target.files);
                  }
                  event.target.value = '';
                }}
              />
            </div>

            <textarea
              ref={inputRef}
              rows={1}
              data-testid="companion-input"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={t('companion.placeholder')}
              className="zv-companion-input"
              style={{
                flex: 1,
                resize: 'none',
                background: 'transparent',
                border: 0,
                color: 'var(--zv-specific-capsule-foreground)',
                fontSize: '13.5px',
                lineHeight: 1.4,
                padding: '4px 0',
                maxHeight: '110px',
              }}
            />

            <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexShrink: 0 }}>
              {onToggleVoice && (
                <button
                  type="button"
                  data-testid="companion-voice-toggle"
                  onClick={onToggleVoice}
                  aria-label={t('companion.voiceMode')}
                  title={t('companion.voiceMode')}
                  style={{
                    width: '28px',
                    height: '28px',
                    borderRadius: '9999px',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    background: 'transparent',
                    color: 'var(--zv-specific-capsule-muted)',
                    border: 0,
                    cursor: 'pointer',
                  }}
                >
                  <Icon name="chrome.microphone" size={15} />
                </button>
              )}

              <button
                type="button"
                data-testid="companion-submit"
                onClick={submitPrompt}
                disabled={!canSubmit}
                aria-label={t('island.send')}
                className="zv-companion-send"
                style={{
                  width: '28px',
                  height: '28px',
                  borderRadius: '9999px',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  border: 0,
                  opacity: canSubmit ? 1 : 0.35,
                  cursor: canSubmit ? 'pointer' : 'not-allowed',
                }}
              >
                <Icon name="chrome.arrow-up" size={15} />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
