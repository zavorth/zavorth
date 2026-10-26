import type { DiscoveredAgentCandidate } from '../../domain/external-agents/discovery/DiscoveredAgentCandidate.js';
import type { ZavorthExternalAgentGatewayService } from '../../domain/execution/application/ZavorthExternalAgentGatewayService.js';
import { ZavorthExternalAgentGatewayService as DefaultGateway } from '../../domain/execution/application/ZavorthExternalAgentGatewayService.js';
import type { ZavorthExternalAgentRegisterInput } from '../../domain/execution/application/ZavorthExternalAgentGatewayService.js';
import type { TriageApproved } from './BatchDiscoveryTriageService.js';

export interface DiscoveryRegistrationRuntime {
  readonly projectRoot?: string;
  /** Structural port for tests; defaults to a project-scoped gateway instance. */
  readonly gateway?: Pick<ZavorthExternalAgentGatewayService, 'registerProfile'>;
}

export interface DiscoveryRegistrationResult {
  readonly registered: ReadonlyArray<{ id: string; candidate: DiscoveredAgentCandidate }>;
  readonly previews: ReadonlyArray<{ id: string; candidate: DiscoveredAgentCandidate }>;
  readonly warnings: readonly string[];
}

const ADAPTER_KINDS: ReadonlySet<string> = new Set(['cli', 'http', 'acp', 'mcp', 'pty']);

function sanitizeId(value: string): string {
  return (
    String(value || '')
      .toLowerCase()
      .replace(/[^a-z0-9._-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 64) || 'agent'
  );
}

function manifestOf(candidate: DiscoveredAgentCandidate): Record<string, unknown> {
  const manifest = candidate.rawManifest;
  if (manifest && typeof manifest === 'object' && !Array.isArray(manifest)) {
    return manifest as Record<string, unknown>;
  }
  return {};
}

function stringField(record: Record<string, unknown>, key: string): string | undefined {
  const value = record[key];
  if (typeof value === 'string' && value.trim()) {
    return value.trim();
  }
  return undefined;
}

/**
 * Registration backbone wiring (Phase P1.b.3).
 *
 * Projects triage-approved candidates onto the canonical
 * gateway.registerProfile — the same registration surface the /agentes
 * command and the TransportSelectionPolicy (P1.a) already consume, so an
 * approved agent becomes immediately visible. Safety is preserved by the
 * gateway itself: registration never enables live execution
 * (liveExecutionEnabled requires an explicit enableLive) and every
 * invocation stays per-run approval-gated.
 */
export class DiscoveryRegistrationService {
  private readonly gateway: Pick<ZavorthExternalAgentGatewayService, 'registerProfile'>;

  constructor(runtime: DiscoveryRegistrationRuntime = {}) {
    this.gateway =
      runtime.gateway ?? new DefaultGateway({ projectRoot: runtime.projectRoot ?? process.cwd() });
  }

  public registerApproved(input: {
    approved: readonly TriageApproved[];
    /** Triage approval is the registration approval; false yields dry-run previews. */
    approvalGranted?: boolean;
  }): DiscoveryRegistrationResult {
    const approvalGranted = input.approvalGranted ?? true;
    const registered: Array<{ id: string; candidate: DiscoveredAgentCandidate }> = [];
    const previews: Array<{ id: string; candidate: DiscoveredAgentCandidate }> = [];
    const warnings: string[] = [];

    for (const { candidate, assessment } of input.approved) {
      const manifest = manifestOf(candidate);
      const anchor =
        stringField(manifest, 'id') ??
        stringField(manifest, 'label') ??
        stringField(manifest, 'name') ??
        stringField(manifest, 'command') ??
        stringField(manifest, 'endpoint') ??
        'agent';
      const id = `discovery-${sanitizeId(anchor)}`;

      const registerInput: ZavorthExternalAgentRegisterInput = {
        id,
        label: stringField(manifest, 'label') ?? anchor,
        command: stringField(manifest, 'command'),
        endpoint:
          stringField(manifest, 'endpoint') ??
          (stringField(manifest, 'host') && typeof manifest.port === 'number'
            ? `${String(manifest.host)}:${manifest.port}`
            : undefined),
        root: stringField(manifest, 'root'),
        allowedCapabilities:
          assessment.capabilities.length > 0
            ? [...assessment.capabilities]
            : candidate.declaredCapabilities && candidate.declaredCapabilities.length > 0
              ? [...candidate.declaredCapabilities]
              : undefined,
        requestedBy: 'discovery-triage',
        source: 'api',
        approvalGranted,
      };
      const preferredTransport = assessment.preferredTransport?.trim();
      if (preferredTransport && ADAPTER_KINDS.has(preferredTransport)) {
        registerInput.adapter = preferredTransport as ZavorthExternalAgentRegisterInput['adapter'];
      }

      try {
        const receipt = this.gateway.registerProfile(registerInput);
        if (receipt.status === 'registered') {
          registered.push({ id, candidate });
        } else if (receipt.status === 'approval-required') {
          previews.push({ id, candidate });
        } else {
          warnings.push(`registration of ${id} ended with status ${receipt.status}`);
        }
      } catch (error: unknown) {
        warnings.push(`registration of ${id} failed: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    return { registered, previews, warnings };
  }
}
