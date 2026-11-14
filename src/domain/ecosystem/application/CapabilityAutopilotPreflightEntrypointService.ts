/**
 * CapabilityAutopilot Preflight Entrypoint — Proposal Engine
 *
 * This service is the entry point for capability preflight checks. It generates
 * proposals (hints, receipts, memory context) for capability execution readiness.
 * It does NOT execute capabilities or modify state — it prepares the context
 * needed by an executor to make informed execution decisions.
 */
import { collapseWhitespace } from '../../../i18n/caseInsensitiveReplace.js';
import type {
  CapabilityAutopilotAudience,
  CapabilityAutopilotSurface,
  CapabilityMemoryRecord,
  OriginalIntentEnvelope,
} from '../../../contracts/capability/CapabilityAutopilotContract.js';
import { CapabilityAutopilotMemoryReplayService } from '../../memory/application/CapabilityAutopilotMemoryReplayService.js';
import { CapabilityAutopilotReceiptService } from './CapabilityAutopilotReceiptService.js';

import type { CapabilityPreflightHintResult } from './CapabilityAutopilotPreflightHintService.js';
import { CapabilityAutopilotPreflightHintService } from './CapabilityAutopilotPreflightHintService.js';
import {
  isAffordanceEnabled,
  resolveSurfaceProfileForChannel,
} from '../../surface/application/surface-affordance/SurfaceProfileRegistry.js';
import {
  CapabilityAutopilotPreflightSurfaceService,
  type CapabilityPreflightSurfacePayload,
} from '../../surface/application/CapabilityAutopilotPreflightSurfaceService.js';
import { CHANNEL_IDS } from '../../channels/catalog/ChannelIdentifiers.js';

export type CapabilityAutopilotPreflightCheck = {
  id: string;
  status: 'pass' | 'warn' | 'fail';
  title: string;
  reason: string;
  evidence: string[];
};

export type CapabilityAutopilotPreflightSnapshot = {
  gate: 'capability-autopilot-preflight-entrypoint';
  surface: 'capability-autopilot-preflight-entrypoint';
  generatedAt: string;
  capabilityId: string;
  status: 'ready' | 'attention' | 'blocked';
  summary: {
    ok: boolean;
    passed: number;
    warnings: number;
    failed: number;
  };
  hint: CapabilityPreflightHintResult;
  records: CapabilityMemoryRecord[];
  payloads: CapabilityPreflightSurfacePayload[];
  checks: CapabilityAutopilotPreflightCheck[];
  nextRecommendedGate: {
    gate: 'capability-autopilot-preflight-action-handler';
    title: string;
    reason: string;
  };
  metadata: Record<string, unknown>;
};

export type CapabilityAutopilotPreflightEntrypointInput = {
  capabilityId: string;
  surfaces?: CapabilityAutopilotSurface[];
  expectedSurfaces?: CapabilityAutopilotSurface[];
  audience?: CapabilityAutopilotAudience;
  rawIntentText?: string | null;
  workspace?: string | null;
  resumeIntent?: OriginalIntentEnvelope | null;
};

type ReceiptLike = Pick<CapabilityAutopilotReceiptService, 'buildCapabilityReceipt'>;
type MemoryReplayLike = Pick<CapabilityAutopilotMemoryReplayService, 'buildMemoryRecord'>;
type HintLike = Pick<CapabilityAutopilotPreflightHintService, 'buildPreflightHint'>;
type SurfaceLike = Pick<CapabilityAutopilotPreflightSurfaceService, 'buildPayloads'>;

export type CapabilityAutopilotPreflightEntrypointRuntime = {
  now?: () => Date;
  receiptService?: ReceiptLike;
  memoryReplayService?: MemoryReplayLike;
  hintService?: HintLike;
  surfaceService?: SurfaceLike;
};

// Gap: kept by name — default fan-out enumerates the deployed ingress transports
// (a coverage list), which capability predicates cannot express.
const DEFAULT_SURFACES: CapabilityAutopilotSurface[] = ['cli', 'web', 'chat', CHANNEL_IDS.telegram, 'api'];
const VALID_SURFACES = new Set<CapabilityAutopilotSurface>([
  'chat',
  'assistant',
  'builder',
  'operator',
  'cli',
  'web',
  CHANNEL_IDS.telegram,
  'mobile',
  'api',
  'system',
]);

export class CapabilityAutopilotPreflightEntrypointService {
  private readonly now: () => Date;
  private readonly receiptService: ReceiptLike;
  private readonly memoryReplayService: MemoryReplayLike;
  private readonly hintService: HintLike;
  private readonly surfaceService: SurfaceLike;

  constructor(runtime: CapabilityAutopilotPreflightEntrypointRuntime = {}) {
    this.now = runtime.now || (() => new Date());
    this.receiptService = runtime.receiptService || new CapabilityAutopilotReceiptService({
      now: this.now,
    });
    this.memoryReplayService = runtime.memoryReplayService || new CapabilityAutopilotMemoryReplayService({
      now: this.now,
    });
    this.hintService = runtime.hintService || new CapabilityAutopilotPreflightHintService({
      now: this.now,
    });
    this.surfaceService = runtime.surfaceService || new CapabilityAutopilotPreflightSurfaceService({
      now: this.now,
    });
  }

  public async buildSnapshot(
    input: CapabilityAutopilotPreflightEntrypointInput,
  ): Promise<CapabilityAutopilotPreflightSnapshot> {
    const generatedAt = this.now().toISOString();
    const capabilityId = this.normalizeCapabilityId(input.capabilityId);
    const audience = input.audience || 'everyday_user';
    const surfaces = this.normalizeSurfaces(input.surfaces);
    const expectedSurfaces = this.normalizeSurfaces(input.expectedSurfaces || surfaces);
    const rawIntentText = input.rawIntentText || input.resumeIntent?.rawText || input.resumeIntent?.normalizedText || null;
    const workspace = input.workspace || input.resumeIntent?.workspace || input.resumeIntent?.executionRequest?.workspace || null;
    const resumeIntent = input.resumeIntent || this.buildDefaultResumeIntent({
      capabilityId,
      audience,
      surface: this.resolveReceiptSurface(surfaces),
      rawIntentText,
      workspace,
      generatedAt,
    });

    const receipt = await this.receiptService.buildCapabilityReceipt(capabilityId, {
      surface: this.resolveReceiptSurface(surfaces),
      audience,
      resumeIntent,
    });
    const memory = this.memoryReplayService.buildMemoryRecord({
      receipt,
      rawIntentText,
      workspace,
    });
    const hint = await this.hintService.buildPreflightHint({
      capabilityId,
      records: [memory],
      receipt,
      rawIntentText,
      workspace,
    });
    const payloads = this.surfaceService.buildPayloads(hint, surfaces, audience);
    const checks = this.buildChecks({
      hint,
      records: [memory],
      payloads,
      expectedSurfaces,
      rawIntentText,
      workspace,
    });

    return this.buildSnapshotFromParts({
      capabilityId,
      generatedAt,
      hint,
      records: [memory],
      payloads,
      checks,
      surfaces,
      expectedSurfaces,
      audience,
    });
  }

  public renderReport(snapshot: CapabilityAutopilotPreflightSnapshot): string {
    const lines: string[] = [];
    lines.push('[capability-autopilot-preflight] Canonical Preflight Entrypoint');
    lines.push(`status: ${snapshot.status}`);
    lines.push(`ok: ${snapshot.summary.ok ? 'yes' : 'no'} | pass=${snapshot.summary.passed} warn=${snapshot.summary.warnings} fail=${snapshot.summary.failed}`);
    lines.push(`capability: ${snapshot.capabilityId}`);
    lines.push(`hint: ${snapshot.hint.status}/${snapshot.hint.hintKind}`);
    lines.push(`recommended: ${snapshot.hint.recommendedNextAction || '<none>'}`);
    lines.push(`surfaces: ${snapshot.payloads.map((payload) => payload.surface).join(', ')}`);
    lines.push('');
    for (const item of snapshot.checks) {
      lines.push(`[${item.status}] ${item.title}`);
      lines.push(`  ${item.reason}`);
      for (const evidence of item.evidence) {
        lines.push(`  - ${evidence}`);
      }
    }
    lines.push('');
    lines.push(`next recommended step: ${snapshot.nextRecommendedGate.gate} - ${snapshot.nextRecommendedGate.title}`);
    lines.push(snapshot.nextRecommendedGate.reason);
    return lines.join('\n');
  }

  private buildSnapshotFromParts(input: {
    capabilityId: string;
    generatedAt: string;
    hint: CapabilityPreflightHintResult;
    records: CapabilityMemoryRecord[];
    payloads: CapabilityPreflightSurfacePayload[];
    checks: CapabilityAutopilotPreflightCheck[];
    surfaces: CapabilityAutopilotSurface[];
    expectedSurfaces: CapabilityAutopilotSurface[];
    audience: CapabilityAutopilotAudience;
  }): CapabilityAutopilotPreflightSnapshot {
    const failed = input.checks.filter((check) => check.status === 'fail').length;
    const warnings = input.checks.filter((check) => check.status === 'warn').length;
    const passed = input.checks.filter((check) => check.status === 'pass').length;

    return {
      gate: 'capability-autopilot-preflight-entrypoint',
      surface: 'capability-autopilot-preflight-entrypoint',
      generatedAt: input.generatedAt,
      capabilityId: input.capabilityId,
      status: failed > 0 ? 'blocked' : warnings > 0 ? 'attention' : 'ready',
      summary: {
        ok: failed === 0,
        passed,
        warnings,
        failed,
      },
      hint: input.hint,
      records: input.records,
      payloads: input.payloads,
      checks: input.checks,
      nextRecommendedGate: {
        gate: 'capability-autopilot-preflight-action-handler',
        title: 'Preflight Action Handler Wiring',
        reason:
          'after the canonical entrypoint, the next step is wiring explicit actions to handlers/API/surfaces without automatically running repair or fallback.',
      },
      metadata: {
        gate: 'capability-autopilot-preflight-entrypoint-alt',
        audience: input.audience,
        surfaces: input.surfaces,
        expectedSurfaces: input.expectedSurfaces,
        autoExecute: false,
      },
    };
  }

  private buildChecks(input: {
    hint: CapabilityPreflightHintResult;
    records: CapabilityMemoryRecord[];
    payloads: CapabilityPreflightSurfacePayload[];
    expectedSurfaces: CapabilityAutopilotSurface[];
    rawIntentText: string | null;
    workspace: string | null;
  }): CapabilityAutopilotPreflightCheck[] {
    const serialized = JSON.stringify({
      hint: input.hint,
      records: input.records,
      payloads: input.payloads,
    });
    const surfaces = new Set(input.payloads.map((payload) => payload.surface));
    const missingSurfaces = input.expectedSurfaces.filter((surface) => !surfaces.has(surface));
    // The 420 contract is enforced on every surface that declared a compact
    // body limit within it (the payload metadata carries the declared limit).
    const compactPayloads = input.payloads.filter(
      (payload) => typeof payload.metadata.compactBodyLimit === 'number'
        && payload.metadata.compactBodyLimit <= 420,
    );

    return [
      this.check(
        'capability-autopilot-preflight:coverage',
        'payloads por surface',
        missingSurfaces.length === 0 ? 'pass' : 'fail',
        'The entrypoint must generate preflight payload for all surfaces expected by the caller.',
        [
          `surfaces=${Array.from(surfaces).join(',') || '<none>'}`,
          `expected=${input.expectedSurfaces.join(',') || '<none>'}`,
          ...missingSurfaces.map((surface) => `missing=${surface}`),
        ],
      ),
      this.check(
        'capability-autopilot-preflight:no-auto-run',
        'no automatic execution',
        input.hint.shouldRunAutomatically === false &&
          input.payloads.every((payload) => payload.shouldRunAutomatically === false) &&
          input.payloads.every((payload) => payload.metadata.autoExecute === false) ? 'pass'
          : 'fail',
        'Preflight hint e payloads so podem sugerir, nunca run.',
        [
          `hintShouldRunAutomatically=${String(input.hint.shouldRunAutomatically)}`,
          ...input.payloads.map((payload) => `${payload.surface}:auto=${String(payload.metadata.autoExecute)}`),
        ],
      ),
      this.check(
        'capability-autopilot-preflight:explicit-actions',
        'actions explicits',
        input.payloads.every((payload) => payload.actions.every((action) => action.requiresExplicitUserAction)) ? 'pass'
          : 'fail',
        'Every preflight action needs explicit user action.',
        input.payloads.map((payload) => `${payload.surface}:actions=${payload.actions.length}`),
      ),
      this.check(
        'capability-autopilot-preflight:no-raw-payload',
        'without payload cru serializado',
        !this.containsProbe(serialized, input.rawIntentText) &&
          !this.containsProbe(serialized, input.workspace) &&
          !serialized.includes('rawText') &&
          !serialized.includes('normalizedText') ? 'pass'
          : 'fail',
        'Public preflight snapshot cannot leak raw intent/workspace.',
        [
          `containsIntentProbe=${String(this.containsProbe(serialized, input.rawIntentText))}`,
          `containsWorkspaceProbe=${String(this.containsProbe(serialized, input.workspace))}`,
          `containsRawKeys=${String(serialized.includes('rawText') || serialized.includes('normalizedText'))}`,
        ],
      ),
      this.check(
        'capability-autopilot-preflight:memory-privacy',
        'redacted memory',
        input.records.every((record) =>
          record.privacy.redacted &&
          !record.privacy.rawIntentStored &&
          !record.privacy.rawWorkspaceStored
        ) ? 'pass'
          : 'fail',
        'Records used in preflight must remain redacted.',
        input.records.map((record) =>
          `${record.memoryId}:redacted=${record.privacy.redacted}:rawIntent=${record.privacy.rawIntentStored}:rawWorkspace=${record.privacy.rawWorkspaceStored}`,
        ),
      ),
      this.check(
        'capability-autopilot-preflight:compact-surfaces',
        'copy compacto',
        compactPayloads.every((payload) => payload.body.length <= 420) ? 'pass' : 'fail',
        'Telegram/mobile must receive a short body.',
        compactPayloads.length > 0
          ? compactPayloads.map((payload) => `${payload.surface}:body=${payload.body.length}`)
          : ['compactSurfaces=<none>'],
      ),
    ];
  }

  private buildDefaultResumeIntent(input: {
    capabilityId: string;
    audience: CapabilityAutopilotAudience;
    surface: CapabilityAutopilotSurface;
    rawIntentText: string | null;
    workspace: string | null;
    generatedAt: string;
  }): OriginalIntentEnvelope {
    const rawText = input.rawIntentText || `Prepare ${input.capabilityId} before continuing the original request.`;

    return {
      intentId: `${input.capabilityId}-preflight-intent`,
      createdAt: input.generatedAt,
      surface: input.surface,
      audience: input.audience,
      userId: 'capability-autopilot-preflight',
      sessionId: 'capability-autopilot-preflight-session',
      taskId: 'capability-autopilot-preflight-task',
      rawText,
      normalizedText: collapseWhitespace(rawText.trim().toLowerCase()),
      requestedCapabilityId: input.capabilityId,
      requestedExecutorName: input.capabilityId.replace(/^executor-/, ''),
      workspace: input.workspace,
      metadata: {
        generatedBy: 'CapabilityAutopilotPreflightEntrypointService',
        gate: 'capability-autopilot-preflight-entrypoint-alt',
      },
    };
  }

  private check(
    id: string,
    title: string,
    status: CapabilityAutopilotPreflightCheck['status'],
    reason: string,
    evidence: string[] = [],
  ): CapabilityAutopilotPreflightCheck {
    return {
      id,
      title,
      status,
      reason,
      evidence,
    };
  }

  private normalizeCapabilityId(value: string): string {
    return String(value || '').trim() || 'unknown-capability';
  }

  private normalizeSurfaces(
    surfaces: CapabilityAutopilotSurface[] | undefined,
  ): CapabilityAutopilotSurface[] {
    const selected = (surfaces && surfaces.length > 0 ? surfaces : DEFAULT_SURFACES)
      .filter((surface): surface is CapabilityAutopilotSurface => VALID_SURFACES.has(surface));
    return Array.from(new Set(selected.length > 0 ? selected : DEFAULT_SURFACES));
  }

  private resolveReceiptSurface(surfaces: CapabilityAutopilotSurface[]): CapabilityAutopilotSurface {
    // Prefer the first surface that declared terminal command actions; fall
    // back to the first surface in the caller's list, then to the terminal.
    const terminalSurface = surfaces.find((surface) =>
      isAffordanceEnabled(resolveSurfaceProfileForChannel(surface), 'terminal_command_actions'));
    return terminalSurface ?? surfaces[0] ?? 'cli';
  }

  private containsProbe(serialized: string, value: string | null): boolean {
    return Boolean(value && serialized.includes(value));
  }
}
