/**
 * Capability update contract.
 *
 * Pin, update, and rollback for installed capabilities/plugins. Every
 * mutation creates a backup first and emits a receipt. Rollback restores
 * the last backup in one command. Fail-closed: no backup, no update.
 */

import { CONTRACTS } from '../registry.js';
import { z } from 'zod';

export const CAPABILITY_UPDATE_CONTRACT_VERSION = CONTRACTS.CAPABILITY_UPDATE;

export const CapabilityUpdateRequestZod = z.object({
  capabilityId: z.string().min(1),
  targetVersion: z.string().min(1).optional(),
  reason: z.string().min(1),
});

export type CapabilityUpdateRequest = z.infer<typeof CapabilityUpdateRequestZod>;

export type CapabilityUpdatePreview = {
  capabilityId: string;
  currentVersion: string | null;
  targetVersion: string;
  hasBackup: boolean;
  installedPath: string;
  changelogHint: string;
};

export type CapabilityUpdateResult = {
  capabilityId: string;
  success: boolean;
  previousVersion: string | null;
  newVersion: string | null;
  backupPath: string | null;
  receiptPath: string | null;
  message: string;
};

export type CapabilityRollbackResult = {
  capabilityId: string;
  success: boolean;
  restoredVersion: string | null;
  message: string;
};
