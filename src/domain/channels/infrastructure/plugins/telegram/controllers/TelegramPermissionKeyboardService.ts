import { InlineKeyboard } from 'grammy';
import { PermissionRequest, PermissionScope } from '@zavorth/contracts/core/PermissionRequest.js';
import {
  resolveApprovalScopes,
  type PermissionScopeContext,
} from '../../../../../../domain/governance/infrastructure/approvals/PermissionScopePolicy.js';

export type TelegramPermissionKeyboardServiceDeps = {
  shortPermissionId: (permission: PermissionRequest) => string;
};

const CONTEXT_BUTTON_LABELS: Record<PermissionScopeContext, Record<PermissionScope, string>> = {
  binding: {
    once: 'Approve once',
    session: 'Approve for this session',
    workspace: 'Use in this project',
    persistent: 'Save for future requests',
  },
  readonly: {
    once: 'Allow for this task only',
    session: 'Allow for this session',
    workspace: 'Allow for this project',
    persistent: 'Always',
  },
  ui: {
    once: 'Approve once',
    session: 'Approve conversation',
    workspace: 'Approve for this project',
    persistent: 'Always',
  },
  standard: {
    once: 'Run once',
    session: 'Session',
    workspace: 'Approve for this project',
    persistent: 'Always',
  },
};

/**
 * Builds the native Telegram approval keyboard from the central scope
 * policy: the same decision table the approval-card engine uses, rendered
 * with surface-local descriptive labels and legacy perm:* callback data.
 */
export class TelegramPermissionKeyboardService {
  constructor(private readonly deps: TelegramPermissionKeyboardServiceDeps) {}

  public buildPermissionKeyboard(permission: PermissionRequest): InlineKeyboard {
    const keyboard = new InlineKeyboard();
    const shortId = this.deps.shortPermissionId(permission);
    const { scopes, context } = resolveApprovalScopes(permission);
    const labels = CONTEXT_BUTTON_LABELS[context];

    scopes.forEach((scope, index) => {
      keyboard.text(labels[scope], `perm:approve:${shortId}:${scope}`);
      if (index === 1) {
        keyboard.row();
      }
    });
    return keyboard.row().text('Reject', `perm:reject:${shortId}`);
  }
}
