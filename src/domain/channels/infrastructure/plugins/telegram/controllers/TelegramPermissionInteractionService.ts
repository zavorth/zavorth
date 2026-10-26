import { Context, InlineKeyboard } from 'grammy';
import { PermissionRequest } from '../../../../../../contracts/core/PermissionRequest.js';
import type { ParsedPermissionCallback } from '../../../../../../domain/governance/infrastructure/approvals/PermissionCallbackAlias.js';
import { TelegramPermissionCallbackService } from './TelegramPermissionCallbackService.js';
import { TelegramPermissionDecisionService } from './TelegramPermissionDecisionService.js';
import { TelegramPermissionKeyboardService } from './TelegramPermissionKeyboardService.js';
import { TelegramPermissionPolicyService } from './TelegramPermissionPolicyService.js';

export type TelegramPermissionInteractionServiceDeps = {
  permissionDecision: TelegramPermissionDecisionService;
  permissionPolicy: TelegramPermissionPolicyService;
  resolvePermissionReference: (ref: string) => Promise<PermissionRequest>;
  shortPermissionId: (permission: PermissionRequest) => string;
  assertHostWritable: () => void;
  resolveUnifiedApprovalFallback?: (
    ctx: Context,
    parsed: ParsedPermissionCallback,
  ) => Promise<boolean>;
};

export class TelegramPermissionInteractionService {
  private readonly callbackService: TelegramPermissionCallbackService;
  private readonly keyboardService: TelegramPermissionKeyboardService;

  constructor(private readonly deps: TelegramPermissionInteractionServiceDeps) {
    this.callbackService = new TelegramPermissionCallbackService({
      permissionDecision: this.deps.permissionDecision,
      permissionPolicy: this.deps.permissionPolicy,
      resolvePermissionReference: this.deps.resolvePermissionReference,
      assertHostWritable: this.deps.assertHostWritable,
      resolveUnifiedApprovalFallback: this.deps.resolveUnifiedApprovalFallback,
    });
    this.keyboardService = new TelegramPermissionKeyboardService({
      shortPermissionId: this.deps.shortPermissionId,
    });
  }

  public async handlePermissionCallback(ctx: Context, data: string): Promise<void> {
    await this.callbackService.handlePermissionCallback(ctx, data);
  }

  public buildPermissionKeyboard(permission: PermissionRequest): InlineKeyboard {
    return this.keyboardService.buildPermissionKeyboard(permission);
  }
}
