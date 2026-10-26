import {
  ZAVORTH_EXTERNAL_AGENT_GATEWAY_CONTRACT_VERSION,
  type ZavorthExternalAgentAdapterKind,
  type ZavorthExternalAgentGatewayReceipt,
  type ZavorthExternalAgentGatewayRegistrySnapshot,
  type ZavorthExternalAgentIsolationKind,
  type ZavorthExternalAgentProfile,
} from '../../../contracts/external/ZavorthExternalAgentGatewayContract.js';
import type { UnifiedToolObservation } from '../../ecosystem/domain/external-agents/UnifiedExternalReceipt.js';
import {
  hashPrompt,
  redactSensitiveText,
  sanitizeProfileForReceipt,
  truncate,
} from './ZavorthExternalAgentGatewaySanitization.js';

export type BuildReceiptInput = {
  kind: 'profile-registration' | 'agent-invocation';
  status: ZavorthExternalAgentGatewayReceipt['status'];
  profile: ZavorthExternalAgentProfile | null;
  requestedBy?: string | null;
  prompt?: string | null;
  approvalProvided: boolean;
  dryRun: boolean;
  outputText: string;
  stdout?: string | null;
  stderr?: string | null;
  adapterInvoked?: boolean;
  command?: string | null;
  args?: string[];
  cwd?: string | null;
  endpoint?: string | null;
  exitCode?: number | null;
  durationMs?: number;
  timedOut?: boolean;
  isolationKind?: ZavorthExternalAgentIsolationKind | null;
  isolationStrongBoundary?: boolean;
  sandboxCommand?: string | null;
  liveExecutionPerformed?: boolean;
  liveNetworkPerformed?: boolean;
  transportUsed?: ZavorthExternalAgentAdapterKind | null;
  transportFailed?: boolean;
  sessionInvalidated?: boolean;
  degradation?: { from: ZavorthExternalAgentAdapterKind; to: ZavorthExternalAgentAdapterKind | null; reason: string } | null;
  unified?: {
    sessionId: string | null;
    toolObservations: UnifiedToolObservation[];
    eventCount: number;
  } | null;
  nextLabel?: string;
  nextCommand?: string | null;
};

export class ZavorthExternalAgentGatewayPresenter {
  public static renderRegistryText(snapshot: ZavorthExternalAgentGatewayRegistrySnapshot): string {
    const lines = [
      'External Agent Gateway',
      `Status: ${snapshot.status}`,
      `Profiles: ${snapshot.summary.total} | enabled ${snapshot.summary.enabled} | live ${snapshot.summary.liveEnabled}`,
      '',
    ];
    if (snapshot.profiles.length === 0) {
      lines.push(
        'No external agent profile registered yet.',
        'Next: use External Agent Onboarding, then register a candidate explicitly.',
      );
    } else {
      lines.push('Profiles');
      for (const profile of snapshot.profiles) {
        const chainKinds = (profile.transports ?? []).map((entry) => entry.kind);
        const chainText = chainKinds.length > 0 ? ` chain=${chainKinds.join('>')}` : '';
        lines.push(
          `- ${profile.id}: ${profile.label}`,
          `  adapter=${profile.adapter}${chainText} status=${profile.status} live=${profile.liveExecutionEnabled ? 'enabled' : 'disabled'}`,
          `  isolation=${profile.isolation.kind}${profile.isolation.strongBoundary ? ' (strong)' : ' (supervised only)'}`,
          `  sees=${profile.root || profile.endpoint || profile.command || 'declared profile only'}`,
        );
      }
    }
    lines.push('', 'Safety: no profile is invoked without per-run approval.');
    return `${lines.join('\n')}\n`;
  }

  public static renderReceiptText(receipt: ZavorthExternalAgentGatewayReceipt): string {
    const transportLine = receipt.execution.transportUsed
      ? `Transport used: ${receipt.execution.transportUsed}`
      : null;
    const degradationLine = receipt.degradation
      ? `Degraded: ${receipt.degradation.from} -> ${receipt.degradation.to ?? 'none'} (${receipt.degradation.reason})`
      : null;
    const unifiedLine = receipt.unified
      ? `Unified: ${receipt.unified.toolObservations.length} tool observation(s), ${receipt.unified.sessionId ? `session ${receipt.unified.sessionId.slice(0, 12)}` : 'no session'}, ${receipt.unified.eventCount} event(s).`
      : null;
    return [
      'External Agent Gateway Receipt',
      `Status: ${receipt.status}`,
      `Kind: ${receipt.kind}`,
      `Profile: ${receipt.profile?.id || 'none'}`,
      `Adapter invoked: ${receipt.execution.adapterInvoked ? 'yes' : 'no'}`,
      `Live execution: ${receipt.execution.liveExecutionPerformed ? 'yes' : 'no'}`,
      `Live network: ${receipt.execution.liveNetworkPerformed ? 'yes' : 'no'}`,
      transportLine,
      degradationLine,
      unifiedLine,
      `Isolation: ${receipt.execution.isolationKind || 'none'}${receipt.execution.isolationStrongBoundary ? ' (strong)' : ''}`,
      '',
      receipt.output.text,
      '',
      `Next: ${receipt.nextAction.label}${receipt.nextAction.command ? ` | ${receipt.nextAction.command}` : ''}`,
    ].filter(Boolean).join('\n');
  }

  public static buildReceipt(now: Date, input: BuildReceiptInput): ZavorthExternalAgentGatewayReceipt {
    return {
      generatedAt: now.toISOString(),
      contractVersion: ZAVORTH_EXTERNAL_AGENT_GATEWAY_CONTRACT_VERSION,
      surface: 'external-agent-gateway',
      kind: input.kind,
      status: input.status,
      profile: sanitizeProfileForReceipt(input.profile),
      request: {
        requestedBy: String(input.requestedBy || 'operator').trim() || 'operator',
        promptHash: input.prompt ? hashPrompt(input.prompt) : null,
        promptPreview: input.prompt ? truncate(redactSensitiveText(input.prompt), 240) : null,
        approvalProvided: input.approvalProvided,
        dryRun: input.dryRun,
      },
      execution: {
        adapterInvoked: input.adapterInvoked === true,
        adapter: input.profile?.adapter || null,
        transportUsed: input.transportUsed ?? null,
        transportFailed: input.transportFailed === true,
        sessionInvalidated: input.sessionInvalidated === true,
        command: input.command || null,
        args: (input.args || []).map((arg) => redactSensitiveText(arg)),
        cwd: input.cwd || null,
        endpoint: input.endpoint ? redactSensitiveText(input.endpoint) : null,
        exitCode: input.exitCode ?? null,
        durationMs: input.durationMs || 0,
        timedOut: input.timedOut === true,
        isolationKind: input.isolationKind || input.profile?.isolation.kind || null,
        isolationStrongBoundary: input.isolationStrongBoundary ?? input.profile?.isolation.strongBoundary ?? false,
        sandboxCommand: input.sandboxCommand === undefined ? null : input.sandboxCommand,
        liveExecutionPerformed: input.liveExecutionPerformed === true,
        liveNetworkPerformed: input.liveNetworkPerformed === true,
      },
      degradation: input.degradation ?? null,
      unified: input.unified ?? null,
      output: {
        text: truncate(redactSensitiveText(input.outputText || '')),
        stdout: input.stdout === undefined ? null : truncate(redactSensitiveText(String(input.stdout || ''))),
        stderr: input.stderr === undefined ? null : truncate(redactSensitiveText(String(input.stderr || ''))),
      },
      nextAction: {
        label: input.nextLabel || 'Review receipt',
        command: input.nextCommand === undefined ? null : input.nextCommand,
      },
      capabilities: {
        toolCallInterception: (input.transportUsed ?? input.profile?.adapter) === 'acp',
        structuredProgress: (input.transportUsed ?? input.profile?.adapter) === 'acp',
        fileChangeTracking: true,
        liveCredentialBroker: true,
      },
      safety: {
        approvalRequired: true,
        approvalBypassAllowed: false,
        noShellInterpolation: true,
        rawSecretsSerialized: false,
        profileOnlyNoDefaultBinding: true,
        filesystemSandboxClaimed: input.isolationStrongBoundary ?? input.profile?.isolation.strongBoundary ?? false,
        localCliIsNotOsSandbox:
          input.profile?.adapter === 'cli' &&
          (input.isolationKind || input.profile.isolation.kind) === 'local-supervised',
        strongIsolationRequiredForUntrustedCli: true,
      },
    };
  }
}
