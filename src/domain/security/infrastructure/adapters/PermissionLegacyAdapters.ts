/**
 * Binds the permission collaborator seams to the legacy services-root
 * concretes until their owning drains land.
 */
import { ConfigVersioningService } from '../../../infrastructure/application/ConfigVersioningService.js';
import { HighRiskConfirmationService } from '../../application/HighRiskConfirmationService.js';
import {
  getUnifiedApprovalHarness,
  PENDING_APPROVAL_TTL_MINUTES,
} from '../../../../domain/governance/infrastructure/approvals/UnifiedApprovalHarnessService.js';
import { surfaceChoiceToUnified } from '../../../../domain/governance/infrastructure/approvals/SurfaceDecisionContract.js';
import type {
  ApprovalReceiptRecorder,
  ConfigSnapshotter,
  HighRiskGate,
  PendingApprovalTtlTable,
  SurfaceChoiceMapper,
} from '../../domain/ports/IPermissionService.js';

export function createDefaultConfigSnapshotter(): ConfigSnapshotter {
  return new ConfigVersioningService();
}

export function createDefaultHighRiskGate(): HighRiskGate {
  return new HighRiskConfirmationService();
}

export function createDefaultApprovalReceiptRecorder(): ApprovalReceiptRecorder {
  return getUnifiedApprovalHarness();
}

export const defaultSurfaceChoiceMapper: SurfaceChoiceMapper = surfaceChoiceToUnified;

export const defaultPendingApprovalTtlTable: PendingApprovalTtlTable = PENDING_APPROVAL_TTL_MINUTES;
