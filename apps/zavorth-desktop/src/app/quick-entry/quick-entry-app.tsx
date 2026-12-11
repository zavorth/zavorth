import { useEffect, useReducer, useRef, useState } from 'react';
import { useTranslator } from '@zavorth/ui';
import { getSurfaceDesktopApi } from '../surface-bridge';
import { isSubmitEnter } from './ime';
import {
  initialQuickComposerState,
  QUICK_TARGET_CURRENT,
  QUICK_TARGET_NEW,
  type QuickComposerEvent,
  quickComposerReducer,
  type QuickComposerState,
  type QuickEntrySessionOption,
  type QuickEntrySubmitPayload,
} from './quick-entry-state';
import { rendererLogger } from '../../core/logging/rendererLogger.js';

export interface QuickEntryAppProps {
  readonly connected?: boolean;
  readonly sessions?: readonly QuickEntrySessionOption[];
  readonly target?: string;
  readonly standalone?: boolean;
  readonly onTargetChange?: (target: string) => void;
  readonly onSubmit?: (payload: QuickEntrySubmitPayload) => Promise<boolean> | boolean | void;
  readonly onDismiss?: () => void;
}

export function QuickEntryApp(props: QuickEntryAppProps = {}) {
  const {
    connected: controlledConnected,
    sessions: controlledSessions,
    target: controlledTarget,
    standalone = false,
    onTargetChange,
    onSubmit,
    onDismiss,
  } = props;
  const t = useTranslator();
  const inputRef = useRef<HTMLInputElement>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [pendingSubmit, setPendingSubmit] = useState(false);

  const [state, dispatch] = useReducer(
    (current: QuickComposerState, event: QuickComposerEvent) => {
      const { send, state: next } = quickComposerReducer(current, event);
      const api = getSurfaceDesktopApi()?.quickEntry;

      if (send && !onSubmit) {
        api?.submit?.(send);
      } else if (!next.visible && current.visible) {
        if (onDismiss) {
          onDismiss();
        } else {
          api?.dismiss?.();
        }
      }

      return next;
    },
    {
      ...initialQuickComposerState,
      connected: controlledConnected ?? initialQuickComposerState.connected,
      sessions: controlledSessions ? [...controlledSessions] : initialQuickComposerState.sessions,
      target: controlledTarget ?? initialQuickComposerState.target,
    },
  );

  useEffect(() => {
    if (controlledConnected === undefined && controlledSessions === undefined) {
      return;
    }
    dispatch({
      type: 'state',
      connected: controlledConnected ?? state.connected,
      sessions: controlledSessions ? [...controlledSessions] : state.sessions,
    });
  }, [controlledConnected, controlledSessions]);

  useEffect(() => {
    if (controlledTarget !== undefined && controlledTarget !== state.target) {
      dispatch({ type: 'target', target: controlledTarget });
    }
  }, [controlledTarget]);

  useEffect(() => {
    const api = getSurfaceDesktopApi()?.quickEntry;

    const offShown = api?.onShown?.(() => {
      setErrorMessage(null);
      dispatch({ type: 'shown' });
      requestAnimationFrame(() => inputRef.current?.focus());
    });

    const offState = api?.onState?.((payload: { connected: boolean; sessions: readonly QuickEntrySessionOption[] }) => {
      if (controlledConnected !== undefined) return;
      dispatch({
        connected: payload?.connected === true,
        sessions: Array.isArray(payload?.sessions) ? [...payload.sessions] : [],
        type: 'state',
      });
    });

    inputRef.current?.focus();

    return () => {
      offShown?.();
      offState?.();
    };
  }, [controlledConnected]);

  const isConnected = controlledConnected ?? state.connected;
  const activeTarget = controlledTarget ?? state.target;
  const isSubmitting = state.submitting || pendingSubmit;

  const triggerDismiss = () => {
    setErrorMessage(null);
    if (onDismiss) {
      onDismiss();
    } else {
      dispatch({ type: 'dismiss' });
    }
  };

  const triggerSubmit = async () => {
    const trimmed = state.draft.trim();
    if (!isConnected || !trimmed || isSubmitting) {
      return;
    }

    if (!onSubmit) {
      dispatch({ type: 'submit' });
      return;
    }

    setPendingSubmit(true);
    setErrorMessage(null);
    try {
      const accepted = await onSubmit({ text: trimmed, target: activeTarget });
      if (accepted === false) {
        setErrorMessage(t('surface.error.promptRejected'));
        return;
      }
      dispatch({ type: 'edit', draft: '' });
    } catch (error: unknown) {
      rendererLogger.error('[QuickEntry] Gateway rejected the prompt.', error);
      const detail = error instanceof Error ? error.message : String(error);
      setErrorMessage(
        /timeout|timed out|did not respond/i.test(detail)
          ? t('error.code.timeout.body')
          : t('surface.error.promptRejected'),
      );
    } finally {
      setPendingSubmit(false);
    }
  };

  return (
    <div
      style={{
        alignItems: 'center',
        background: 'transparent',
        display: 'flex',
        height: standalone ? '100vh' : 'auto',
        justifyContent: 'center',
        padding: 12,
        width: standalone ? '100vw' : '100%',
      }}
    >
      <form
        data-testid="floating-surface-quick-entry"
        onSubmit={(event) => {
          event.preventDefault();
          void triggerSubmit();
        }}
        style={{
          background: 'var(--ui-bg-elevated, var(--background))',
          border: '1px solid var(--ui-stroke-secondary, rgba(127,127,127,0.35))',
          borderRadius: 12,
          boxShadow: '0 18px 48px rgba(0,0,0,0.38)',
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
          padding: '10px 14px',
          width: '100%',
        }}
      >
        <div style={{ alignItems: 'center', display: 'flex', gap: 10 }}>
          <span
            aria-hidden
            style={{
              color: 'var(--muted-foreground, #8a8a8a)',
              flexShrink: 0,
              fontSize: 15,
              lineHeight: 1,
              userSelect: 'none',
            }}
          >
            ›
          </span>
          <input
            aria-label={t('quickEntry.title')}
            autoCapitalize="off"
            autoComplete="off"
            autoCorrect="off"
            data-testid="quick-entry-input"
            disabled={!isConnected}
            onBlur={(event) => {
              if (!event.relatedTarget && !onDismiss && !onSubmit) {
                dispatch({ type: 'blur' });
              }
            }}
            onChange={(event) => {
              if (errorMessage) setErrorMessage(null);
              dispatch({ draft: event.target.value, type: 'edit' });
            }}
            onKeyDown={(event) => {
              if (isSubmitEnter(event) && !event.shiftKey) {
                event.preventDefault();
                void triggerSubmit();
              } else if (event.key === 'Escape') {
                event.preventDefault();
                triggerDismiss();
              }
            }}
            placeholder={
              isConnected ? t('quickEntry.placeholder') : t('quickEntry.disconnected')
            }
            ref={inputRef}
            spellCheck={false}
            style={{
              background: 'transparent',
              border: 'none',
              color: 'var(--foreground, #eee)',
              flex: 1,
              fontFamily: 'inherit',
              fontSize: 15,
              minWidth: 0,
              opacity: isConnected ? 1 : 0.55,
              outline: 'none',
            }}
            value={state.draft}
          />
          <button
            data-testid="quick-entry-submit-button"
            disabled={!isConnected || !state.draft.trim() || isSubmitting}
            style={{
              background: 'var(--accent-primary, #6366f1)',
              border: 'none',
              borderRadius: 6,
              color: 'var(--zv-alias-text-on-brand)',
              cursor: isConnected && state.draft.trim() && !isSubmitting ? 'pointer' : 'not-allowed',
              fontSize: 12,
              fontWeight: 500,
              opacity: isConnected && state.draft.trim() && !isSubmitting ? 1 : 0.45,
              padding: '4px 10px',
            }}
            type="submit"
          >
            {t('quickEntry.submit')}
          </button>
        </div>

        <div style={{ alignItems: 'center', display: 'flex', gap: 8 }}>
          <label
            htmlFor="quick-entry-target"
            style={{
              color: 'var(--muted-foreground, #8a8a8a)',
              flexShrink: 0,
              fontSize: 11,
              userSelect: 'none',
            }}
          >
            {t('quickEntry.sendTo')}
          </label>
          <select
            aria-label={t('quickEntry.sendTo')}
            data-testid="quick-entry-target-select"
            disabled={!isConnected}
            id="quick-entry-target"
            onChange={(event) => {
              const nextTarget = event.target.value;
              dispatch({ target: nextTarget, type: 'target' });
              onTargetChange?.(nextTarget);
            }}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.preventDefault();
                triggerDismiss();
              }
            }}
            style={{
              background: 'transparent',
              border: '1px solid var(--ui-stroke-secondary, rgba(127,127,127,0.35))',
              borderRadius: 6,
              color: 'var(--foreground, #eee)',
              fontSize: 11,
              maxWidth: 320,
              padding: '2px 6px',
            }}
            value={activeTarget}
          >
            <option value={QUICK_TARGET_CURRENT}>{t('quickEntry.targetCurrent')}</option>
            <option value={QUICK_TARGET_NEW}>{t('workspace.newSession')}</option>
            {state.sessions.map((session) => (
              <option key={session.id} value={session.id}>
                {session.title}
              </option>
            ))}
          </select>
        </div>

        {errorMessage && (
          <div
            data-testid="quick-entry-submit-error"
            role="alert"
            style={{
              color: 'var(--zv-alias-danger-solid)',
              fontSize: 11,
              paddingLeft: 18,
            }}
          >
            {errorMessage}
          </div>
        )}
      </form>
    </div>
  );
}
