import type { ApprovalTransportKind } from '@zavorth/core';
import { CHANNEL_IDS } from '../../../channels/catalog/ChannelIdentifiers.js';

export interface ApprovalTransportResolutionInput {
  readonly surface?: string | null;
  readonly hasInteractiveClient?: boolean;
  readonly isAsyncChannel?: boolean;
  readonly headless?: boolean;
}

/**
 * Classifies how an approval prompt can reach a human operator so headless
 * callers (cron, daemons, CLI non-interactive, benchmarks) fail fast in < 50ms
 * instead of hanging on a 300s polling loop.
 */
export function resolveApprovalTransportKind(
  input: ApprovalTransportResolutionInput = {},
): ApprovalTransportKind {
  if (input.headless === true) {
    return 'headless_none';
  }
  if (input.hasInteractiveClient === true) {
    return 'interactive_push';
  }
  const surface = String(input.surface ?? '').trim().toLowerCase();
  if (surface === 'desktop' || surface === 'web' || surface === 'tui' || surface === 'interactive') {
    return 'interactive_push';
  }
  if (
    input.isAsyncChannel === true ||
    surface === CHANNEL_IDS.telegram ||
    surface === CHANNEL_IDS.discord ||
    surface === CHANNEL_IDS.slack ||
    surface === CHANNEL_IDS.whatsapp
  ) {
    return 'async_channel';
  }
  return 'headless_none';
}

export class HeadlessApprovalUnavailableError extends Error {
  public readonly transportKind: ApprovalTransportKind = 'headless_none';
  public readonly actionName: string;

  public constructor(actionName: string, reason?: string) {
    super(
      reason ??
        `Approval required for "${actionName}", but no interactive approval transport is attached (headless_none).`,
    );
    this.name = 'HeadlessApprovalUnavailableError';
    this.actionName = actionName;
  }
}

export function isHeadlessApprovalTransport(kind: ApprovalTransportKind): boolean {
  return kind === 'headless_none';
}

export type { ApprovalTransportKind };
