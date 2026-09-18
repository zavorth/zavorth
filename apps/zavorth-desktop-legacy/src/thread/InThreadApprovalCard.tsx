import { useEffect, useMemo, useCallback, useState } from 'react';
import { Badge, Button } from '../primitives/ui';
import { t } from '../i18n';
import type { ApprovalSurfaceProjection } from '../apiClient';
import { DiffViewerPanel } from './DiffViewerPanel';

export type ApprovalRisk = 'low' | 'medium' | 'high' | string;

/** Hermes/MiMo style choices. */
export type ApprovalChoice = 'once' | 'session' | 'always' | 'deny';

const CHOICE_ORDER: ApprovalChoice[] = ['once', 'session', 'always', 'deny'];

const DEFAULT_KEYS: Record<ApprovalChoice, string> = {
  once: '1',
  session: '2',
  always: '3',
  deny: '4',
};

const DEFAULT_LABEL_KEYS: Record<ApprovalChoice, string> = {
  once: 'thread.approvalOnce',
  session: 'thread.approvalSession',
  always: 'thread.approvalAlways',
  deny: 'thread.approvalDeny',
};

const CHOICE_HINT_KEYS: Record<ApprovalChoice, string> = {
  once: 'thread.hintOnce',
  session: 'thread.hintSession',
  always: 'thread.hintAlways',
  deny: 'thread.hintDeny',
};

export type InThreadApprovalCardProps = {
  id: string;
  title: string;
  summary?: string;
  risk?: ApprovalRisk;
  busy?: boolean;
  /**
   * Unified diff preview for file-mutation approvals. Render-only: the
   * mutation stays gated behind the explicit approve decision below.
   */
  diffText?: string | null;
  /** Rich surface projection (shortcuts, copy targets, open receipt). */
  surfaceProjection?: ApprovalSurfaceProjection | null;
  onDecide(id: string, choice: ApprovalChoice): void | Promise<void>;
  /**
   * Free-text "other" escape, parity with the channel-mesh spine: the answer
   * denies fail-closed and is relayed to the agent as decision context.
   */
  onDecideOther?(id: string, answer: string): void | Promise<void>;
  onOpenReview(): void;
  /** Called when openReceipt has no href but has approvalId. */
  onOpenReceipt?(approvalId: string): void;
  /** Stack index if part of an ordered approval queue. */
  stackIndex?: number;
  /** Total count of pending approvals in the stack. */
  stackTotal?: number;
  /** Number of pending approvals queued beyond visible stack limit. */
  queuedCount?: number;
  /** Receipt info if item was resolved. */
  receiptId?: string | null;
};

function riskTone(risk?: string): 'ready' | 'warning' | 'danger' | 'muted' {
  const value = String(risk || '').toLowerCase();
  if (value === 'high' || value === 'critical' || value === 'danger') return 'danger';
  if (value === 'medium') return 'warning';
  if (value === 'low') return 'ready';
  return 'muted';
}

function riskLabel(risk?: string): string {
  const value = String(risk || '').toLowerCase();
  if (value === 'high' || value === 'medium' || value === 'low' || value === 'critical' || value === 'danger') {
    return value;
  }
  return risk ? String(risk) : '—';
}

function isApprovalChoice(value: string | null | undefined): value is ApprovalChoice {
  return value === 'once' || value === 'session' || value === 'always' || value === 'deny';
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName.toLowerCase();
  if (tag === 'input' || tag === 'textarea' || tag === 'select') return true;
  if (target.isContentEditable) return true;
  return Boolean(target.closest('input, textarea, select, [contenteditable="true"]'));
}

function resolveChoiceFromShortcut(
  shortcut: { choice?: string | null; optionId?: string; label?: string },
): ApprovalChoice | null {
  if (isApprovalChoice(shortcut.choice)) return shortcut.choice;
  const candidates = [shortcut.optionId, shortcut.label]
    .map((value) => String(value || '').trim().toLowerCase())
    .filter(Boolean);
  for (const choice of CHOICE_ORDER) {
    if (candidates.some((value) => value === choice || value === `perm-${choice}`)) return choice;
  }
  if (candidates.some((value) => value === 'reject' || value === 'deny')) return 'deny';
  if (candidates.some((value) => value === 'approve' || value === 'run-once' || value === 'once')) return 'once';
  if (candidates.some((value) => value === 'session')) return 'session';
  if (candidates.some((value) => value === 'always')) return 'always';
  return null;
}

export function InThreadApprovalCard(props: InThreadApprovalCardProps) {
  const busy = Boolean(props.busy);
  const title = props.title || t('thread.approvalTitle');
  const projection = props.surfaceProjection ?? null;
  const [otherOpen, setOtherOpen] = useState(false);
  const [otherAnswer, setOtherAnswer] = useState('');

  const choiceButtons = useMemo(() => {
    const shortcuts = projection?.shortcuts || [];
    return CHOICE_ORDER.map((choice) => {
      const fromShortcut = shortcuts.find((s) => resolveChoiceFromShortcut(s) === choice);
      const key = fromShortcut?.key || DEFAULT_KEYS[choice];
      const label = fromShortcut?.label || t(DEFAULT_LABEL_KEYS[choice]);
      return { choice, key, label };
    });
  }, [projection?.shortcuts]);

  const shortcutsEnabled =
    projection?.keyboardShortcuts !== false &&
    !busy;

  const copyTarget = useMemo(() => {
    const targets = projection?.copyTargets || [];
    const byId = targets.find((t) => t.id === 'approvalId');
    if (byId) return byId;
    return {
      id: 'approvalId',
      label: t('thread.copyApprovalId'),
      value: props.id,
    };
  }, [projection?.copyTargets, props.id]);

  const openReceipt = projection?.openReceipt ?? null;

  const handleDecide = useCallback(
    (choice: ApprovalChoice) => {
      if (busy) return;
      void props.onDecide(props.id, choice);
    },
    [busy, props.id, props.onDecide],
  );

  const expiresAt = projection?.expiresAt || null;
  const timeoutSeconds = projection?.timeoutSeconds || 30;

  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(() => {
    if (!expiresAt) return null;
    return Math.max(0, Math.floor((new Date(expiresAt).getTime() - Date.now()) / 1000));
  });

  useEffect(() => {
    if (!expiresAt || busy) return;

    const timer = setInterval(() => {
      const diff = Math.max(0, Math.floor((new Date(expiresAt).getTime() - Date.now()) / 1000));
      setRemainingSeconds(diff);
      if (diff <= 0) {
        clearInterval(timer);
        // Fail-closed auto-deny on timer expiration
        handleDecide('deny');
      }
    }, 1000);

    return () => clearInterval(timer);
  }, [expiresAt, busy, handleDecide]);

  const handleDecideOther = useCallback(() => {
    const answer = otherAnswer.trim();
    if (busy || !answer || !props.onDecideOther) return;
    setOtherOpen(false);
    setOtherAnswer('');
    void props.onDecideOther(props.id, answer);
  }, [busy, otherAnswer, props.id, props.onDecideOther]);

  useEffect(() => {
    if (!shortcutsEnabled) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (isEditableTarget(event.target)) return;

      if (event.key === 'Enter') {
        event.preventDefault();
        handleDecide('once');
        return;
      }

      const match = (projection?.shortcuts || []).find((s) => s.key === event.key);
      let choice: ApprovalChoice | null = null;
      if (match) {
        choice = resolveChoiceFromShortcut(match);
      } else if (event.key === '1') {
        choice = 'once';
      } else if (event.key === '2') {
        choice = 'session';
      } else if (event.key === '3') {
        choice = 'always';
      } else if (event.key === '4') {
        choice = 'deny';
      }
      if (!choice) return;

      event.preventDefault();
      handleDecide(choice);
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [shortcutsEnabled, projection?.shortcuts, handleDecide]);

  const handleCopyId = useCallback(() => {
    const value = String(copyTarget.value || props.id || '').trim();
    if (!value) return;
    void navigator.clipboard?.writeText?.(value).catch(() => {
      // Clipboard may be unavailable in restricted contexts; ignore silently.
    });
  }, [copyTarget.value, props.id]);

  const handleOpenReceipt = useCallback(() => {
    if (!openReceipt) return;
    const href = String(openReceipt.href || '').trim();
    if (href) {
      window.open(href, '_blank', 'noopener,noreferrer');
      return;
    }
    const approvalId = String(openReceipt.approvalId || props.id || '').trim();
    if (approvalId && props.onOpenReceipt) {
      props.onOpenReceipt(approvalId);
    }
  }, [openReceipt, props.id, props.onOpenReceipt]);

  const buttonVariant = (choice: ApprovalChoice): 'default' | 'secondary' | 'ghost' | 'destructive' => {
    if (choice === 'once') return 'default';
    if (choice === 'session') return 'secondary';
    if (choice === 'always') return 'ghost';
    return 'destructive';
  };

  return (
    <div
      className="zvd-approval-card zvd-approval-card--in-thread"
      role="region"
      aria-label={t('thread.approvalTitle')}
    >
      <div className="zvd-approval-card__head">
        <div className="zvd-approval-card__titles">
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <span className="zvd-approval-card__eyebrow">{t('thread.approvalTitle')}</span>
            {props.stackTotal && props.stackTotal > 1 ? (
              <Badge tone="muted" className="zvd-approval-card__stack">
                {t('thread.stackIndicator')
                  .replace('{current}', String((props.stackIndex ?? 0) + 1))
                  .replace('{total}', String(props.stackTotal))}
                {props.queuedCount ? ` ${t('thread.queuedCount').replace('{count}', String(props.queuedCount))}` : ''}
              </Badge>
            ) : null}
            {props.receiptId ? (
              <Badge tone="ready" className="zvd-approval-card__receipt" title={props.receiptId}>
                {t('thread.receiptLabel')}: {props.receiptId.length > 12 ? `${props.receiptId.slice(0, 12)}…` : props.receiptId}
              </Badge>
            ) : null}
          </div>
          <strong className="zvd-approval-card__title">{title}</strong>
          {props.summary ? (
            <p className="zvd-approval-card__summary">{props.summary}</p>
          ) : null}
        </div>
        {props.risk ? (
          <Badge tone={riskTone(props.risk)} className="zvd-approval-card__risk">
            {riskLabel(props.risk)}
          </Badge>
        ) : null}
      </div>

      {remainingSeconds !== null ? (
        <div
          className="zvd-approval-countdown"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            marginBottom: '10px',
            padding: '4px 8px',
            backgroundColor: 'rgba(210, 153, 34, 0.08)',
            border: '1px solid rgba(210, 153, 34, 0.25)',
            borderRadius: '6px',
          }}
        >
          <div style={{ flex: 1, height: '4px', backgroundColor: '#21262d', borderRadius: '2px', overflow: 'hidden' }}>
            <div
              style={{
                height: '100%',
                width: `${Math.min(100, Math.max(0, (remainingSeconds / timeoutSeconds) * 100))}%`,
                backgroundColor: remainingSeconds <= 5 ? '#f85149' : '#d29922',
                transition: 'width 1s linear',
              }}
            />
          </div>
          <span style={{ fontSize: '11px', color: remainingSeconds <= 5 ? '#f85149' : '#d29922', fontFamily: 'monospace', fontWeight: 600 }}>
            {remainingSeconds}s {t('thread.untilAutoDeny')}
          </span>
        </div>
      ) : null}

      {props.diffText ? (
        <div className="zvd-approval-card__diff">
          <DiffViewerPanel diffText={props.diffText} compact maxLines={120} />
        </div>
      ) : null}

      <div className="zvd-approval-card__actions" style={{ flexWrap: 'wrap', gap: '0.35rem' }}>
        {choiceButtons.map(({ choice, key, label }) => (
          <Button
            key={choice}
            variant={buttonVariant(choice)}
            size="sm"
            disabled={busy}
            onClick={() => handleDecide(choice)}
            title={t(CHOICE_HINT_KEYS[choice])}
          >
            {label}
            {shortcutsEnabled && key ? (
              <span className="zvd-approval-card__key-hint" aria-hidden="true">
                {' '}
                ({key})
              </span>
            ) : null}
          </Button>
        ))}
        <Button variant="ghost" size="sm" onClick={handleCopyId} title={copyTarget.label}>
          {copyTarget.label || t('thread.copyApprovalId')}
        </Button>
        {props.onDecideOther ? (
          <Button
            variant="ghost"
            size="sm"
            disabled={busy}
            onClick={() => setOtherOpen((open) => !open)}
            title={t('thread.hintOther')}
          >
            {t('thread.otherChoice')}
          </Button>
        ) : null}
        {openReceipt ? (
          <Button
            variant="ghost"
            size="sm"
            onClick={handleOpenReceipt}
            title={openReceipt.label || t('thread.openReceipt')}
          >
            {openReceipt.label || t('thread.openReceipt')}
          </Button>
        ) : null}
        <Button variant="ghost" size="sm" onClick={props.onOpenReview}>
          {t('thread.details')}
        </Button>
      </div>

      {props.onDecideOther && otherOpen ? (
        <form
          className="zvd-approval-card__other"
          role="search"
          onSubmit={(event) => {
            event.preventDefault();
            handleDecideOther();
          }}
        >
          <input
            type="text"
            value={otherAnswer}
            disabled={busy}
            autoFocus
            onChange={(event) => setOtherAnswer(event.target.value)}
            placeholder={t('thread.otherPlaceholder')}
            aria-label={t('thread.otherAriaLabel')}
          />
          <Button type="submit" variant="secondary" size="sm" disabled={busy || !otherAnswer.trim()}>
            {t('thread.sendAnswer')}
          </Button>
        </form>
      ) : null}
    </div>
  );
}
