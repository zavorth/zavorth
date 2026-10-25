/**
 * Governance tool registry - policies, approvals, credentials and audit
 * surfaces.
 *
 * Category slice of the bootstrapToolRuntime decomposition: the governed
 * (approval-gated, confirmation-requiring) adapter set - external connection
 * and credential management, encrypted vault and site sign-in, revocable
 * share links with audit receipts, governed system upgrades and environment
 * diagnostics.
 */

import type { ToolRegistry } from '../../domain/ecosystem/tools/ToolRegistry.js';
import { registerNetworkGovernedAdapterTools } from '../bootstrapToolRuntime.Network.GovernedAdapters.js';

/** Registers the governed, approval-gated adapter tools. */
export function registerGovernanceTools(toolRegistry: ToolRegistry): void {
  registerNetworkGovernedAdapterTools(toolRegistry);
}
