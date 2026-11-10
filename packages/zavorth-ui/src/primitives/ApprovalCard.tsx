import type { ReactElement } from 'react';
import type { MessageKey } from '../i18n/catalog';
import { useTranslator } from '../i18n/react';
import { Badge } from './Badge';
import type { BadgeTone } from './Badge';
import { Button } from './Button';

/**
 * How much an action can hurt.
 *
 * The vocabulary is the runtime's, not the UI's: the same levels the backend
 * uses to decide whether an action may proceed unattended.
 */
export type ApprovalRisk = 'safe' | 'low' | 'medium' | 'high' | 'critical' | 'unknown';

/** The choice an operator makes about a pending action. */
export type ApprovalDecision = 'approve' | 'deny';

const RISK_TONE: Readonly<Record<ApprovalRisk, BadgeTone>> = {
  safe: 'neutral',
  low: 'neutral',
  medium: 'accent',
  high: 'warning',
  critical: 'danger',
  unknown: 'neutral',
};

const RISK_MESSAGE_KEY: Readonly<Record<ApprovalRisk, MessageKey>> = {
  safe: 'risk.safe',
  low: 'risk.low',
  medium: 'risk.medium',
  high: 'risk.high',
  critical: 'risk.critical',
  unknown: 'risk.unknown',
};

export interface ApprovalCardProps {
  /** What the operator is being asked to allow. */
  readonly title: string;
  /** How much the action can hurt. */
  readonly risk: ApprovalRisk;
  /** The command or action under review. */
  readonly command?: string;
  /** Why the action was requested. */
  readonly reason?: string;
  /** Who asked for the action. */
  readonly requestedBy?: string;
  /** When the request stops being answerable. */
  readonly expiresAt?: string;
  /** Called when the operator allows the action. */
  readonly onApprove?: () => void;
  /** Called when the operator refuses the action. */
  readonly onDeny?: () => void;
  /** Overrides the localized approve label. */
  readonly approveLabel?: string;
  /** Overrides the localized deny label. */
  readonly denyLabel?: string;
}

/**
 * A request for permission, shown as a card.
 *
 * The card is deliberately calm. It does not flash, it does not use a warning
 * colour as a frame, and it does not ask for a decision before it has shown
 * the command. The risk is carried by one badge; the reading is carried by
 * the copy.
 */
export function ApprovalCard({
  title,
  risk,
  command,
  reason,
  requestedBy,
  expiresAt,
  onApprove,
  onDeny,
  approveLabel,
  denyLabel,
}: ApprovalCardProps): ReactElement {
  const t = useTranslator();

  const rows: Array<{ label: string; value: string; plain: boolean }> = [];
  if (command) {
    rows.push({ label: t('approval.command'), value: command, plain: false });
  }
  if (reason) {
    rows.push({ label: t('approval.reason'), value: reason, plain: true });
  }
  if (requestedBy) {
    rows.push({ label: t('approval.requestedBy'), value: requestedBy, plain: true });
  }
  if (expiresAt) {
    rows.push({ label: t('approval.expires'), value: expiresAt, plain: true });
  }

  return (
    <article className="zv-approval-card" aria-label={t('approval.title')}>
      <div className="zv-approval-card__header">
        <h3 className="zv-approval-card__title">{title}</h3>
        <Badge tone={RISK_TONE[risk]}>{t(RISK_MESSAGE_KEY[risk])}</Badge>
      </div>

      {rows.length > 0 ? (
        <dl className="zv-approval-card__rows">
          {rows.map((row) => (
            <div className="zv-approval-card__row" key={row.label}>
              <dt className="zv-approval-card__row-label">{row.label}</dt>
              <dd className={row.plain ? 'zv-approval-card__row-value zv-approval-card__row-value--plain' : 'zv-approval-card__row-value'}>
                {row.value}
              </dd>
            </div>
          ))}
        </dl>
      ) : null}

      <div className="zv-approval-card__actions">
        {onDeny ? (
          <Button variant="ghost" size="sm" onClick={onDeny}>
            {denyLabel ?? t('action.deny')}
          </Button>
        ) : null}
        {onApprove ? (
          <Button variant="primary" size="sm" onClick={onApprove}>
            {approveLabel ?? t('action.approve')}
          </Button>
        ) : null}
      </div>
    </article>
  );
}
