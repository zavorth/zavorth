import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { PantheonFederationService, type FederationSourceType } from './PantheonFederationService.js';
import { CatalogIntentResolver, type IntentResolutionResult } from './CatalogIntentResolver.js';
import { CapabilityProbationService, type StagingPreviewPlan } from './CapabilityProbationService.js';
import { IdentityGraphProfileService } from './IdentityGraphProfileService.js';
import { logger } from '../../../logger.js';

export interface WhyCapabilityExplanation {
  readonly capabilityId: string;
  readonly contentHash: string;
  readonly provenanceSource: string;
  readonly trustScore: number;
  readonly trustChain: readonly string[];
  readonly tier: string;
  readonly isQuarantined: boolean;
  readonly quarantineReason?: string;
  readonly reputationScore: number;
  readonly totalRuns: number;
  readonly successRate: number;
  readonly declaredBlastRadius: readonly string[];
  readonly explanationText: string;
}

export interface CapabilityInstallResult {
  readonly status: 'preview_only' | 'installed_probation' | 'synthesized_and_installed' | 'rejected';
  readonly capabilityId?: string;
  readonly previewPlan?: StagingPreviewPlan;
  readonly intentResolution?: IntentResolutionResult;
  readonly message: string;
}

export interface CapabilityAuditEntry {
  readonly capabilityId: string;
  readonly tier: string;
  readonly contentHash: string;
  readonly receiptsCount: number;
  readonly quarantined: boolean;
}

export interface PantheonTelemetryAuditorOptions {
  readonly federation?: PantheonFederationService;
  readonly resolver?: CatalogIntentResolver;
  readonly probation?: CapabilityProbationService;
  readonly profile?: IdentityGraphProfileService;
}

export class PantheonTelemetryAuditor {
  public readonly federation: PantheonFederationService;
  public readonly resolver: CatalogIntentResolver;
  public readonly probation: CapabilityProbationService;
  public readonly profile: IdentityGraphProfileService;

  constructor(options: PantheonTelemetryAuditorOptions = {}) {
    this.federation = options.federation ?? new PantheonFederationService();
    this.resolver = options.resolver ?? new CatalogIntentResolver();
    this.probation = options.probation ?? new CapabilityProbationService();
    this.profile = options.profile ?? new IdentityGraphProfileService();
  }

  public connect(
    location: string,
    options: { readonly id?: string; readonly type?: FederationSourceType; readonly trust?: number } = {},
  ): { readonly sourceId: string; readonly location: string; readonly defaultTrust: number } {
    const sourceId = options.id || `peer-${crypto.randomBytes(4).toString('hex')}`;
    const defaultTrust = options.trust ?? 0.7;

    this.federation.registerSource({
      id: sourceId,
      type: options.type ?? 'lan_peer',
      location,
      defaultTrust,
      isLocal: false,
    });

    return {
      sourceId,
      location,
      defaultTrust,
    };
  }

  public async install(
    intentOrId: string,
    options: {
      readonly consent?: boolean;
      readonly autoSynthesizeDelta?: boolean;
    } = {},
  ): Promise<CapabilityInstallResult> {
    const raw = String(intentOrId || '').trim();
    if (!raw) {
      return {
        status: 'rejected',
        message: 'Install target or intent cannot be empty.',
      };
    }

    let targetCapability = this.federation.getCapabilityByHashOrId(raw);

    if (!targetCapability) {
      const allKnown = this.federation.listCapabilities();
      const resolved = this.resolver.resolveIntent(raw, allKnown);

      if (resolved.topCandidate && resolved.isExactMatch) {
        targetCapability = resolved.topCandidate.capability;
      } else if (resolved.deltaSynthesisRequired && options.autoSynthesizeDelta) {
        if (!options.consent) {
          return {
            status: 'preview_only',
            intentResolution: resolved,
            message: `Intent "${raw}" requires synthesis: operator consent required before proceeding.`,
          };
        }

        const synthesisResult = await this.resolver.synthesizeDelta({
          intent: resolved.intent,
          missingRequirements: resolved.missingRequirements,
          operatorConsent: true,
          executeInSandboxFirst: true,
          compensationPlan: [{ kind: resolved.intent.action, inverse: `undo_${resolved.intent.action}` }],
        });

        if (!synthesisResult.canonized || !synthesisResult.synthesizedEntry) {
          return {
            status: 'rejected',
            intentResolution: resolved,
            message: `Synthesis failed: ${synthesisResult.reason}`,
          };
        }

        targetCapability = synthesisResult.synthesizedEntry;
        this.federation.registerLocalCapability(targetCapability);

        try {
          const privateDir = path.join(process.cwd(), '.zavorth', 'capabilities', 'private');
          fs.mkdirSync(privateDir, { recursive: true });
          fs.writeFileSync(
            path.join(privateDir, `${targetCapability.id}.json`),
            JSON.stringify(targetCapability, null, 2),
            'utf8',
          );
        } catch (error) { logger.debug('Graceful fallback', error); }
      } else {
        return {
          status: 'preview_only',
          intentResolution: resolved,
          message: `Intent "${raw}" does not have an exact capability match. Available candidates: ${resolved.candidates
            .map((c) => c.capability.name)
            .join(', ') || 'none'}. Set autoSynthesizeDelta=true to generate an adapter.`,
        };
      }
    }

    const preview = this.probation.buildStagingPreview(targetCapability);

    if (!options.consent) {
      return {
        status: 'preview_only',
        capabilityId: targetCapability.id,
        previewPlan: preview,
        message: `Staging preview ready for "${targetCapability.name}". Explicit operator consent required to activate.`,
      };
    }

    this.profile.setDecisionNode({
      id: `pin-${targetCapability.id}`,
      type: 'pinned_capability',
      key: `cap:pinned:${targetCapability.id}`,
      value: {
        id: targetCapability.id,
        contentHash: targetCapability.contentHash,
        version: targetCapability.version,
      },
      origin: 'user_override',
    });

    return {
      status: 'installed_probation',
      capabilityId: targetCapability.id,
      previewPlan: preview,
      message: `Capability "${targetCapability.name}" installed into staging in tier "probation".`,
    };
  }

  public why(capabilityId: string): WhyCapabilityExplanation {
    const entry = this.federation.getCapabilityByHashOrId(capabilityId);
    if (!entry) {
      throw new Error(`Unknown capability "${capabilityId}". Cannot explain provenance.`);
    }

    const trustEval = this.federation.evaluateTransitiveTrust(entry.contentHash);
    const tier = this.probation.getCapabilityTier(entry.id);
    const quarantine = this.probation.isQuarantined(entry.id);
    const reputation = this.resolver.getReputation(entry.id);

    const successRate =
      reputation.totalRuns > 0 ? (reputation.successCount / reputation.totalRuns) * 100 : 100;

    const explanationText = [
      `Capability: ${entry.name} (${entry.id}) [v${entry.version}]`,
      `Content Address: sha256:${entry.contentHash}`,
      `Lifecycle Tier: ${tier} ${quarantine.quarantined ? '[QUARANTINED]' : ''}`,
      `Trust Status: ${trustEval.trusted ? 'TRUSTED' : 'UNTRUSTED'} (score: ${trustEval.score.toFixed(2)}, chain: ${trustEval.chain.join(' -> ') || 'direct'})`,
      `Outcome Reputation: score ${reputation.score.toFixed(2)} across ${reputation.totalRuns} runs (${successRate.toFixed(1)}% success)`,
      `Declared Blast Radius: [${entry.blastRadius.join(', ') || 'none'}]`,
      quarantine.quarantined ? `Quarantine Details: ${quarantine.reason}` : 'System status normal.',
    ].join('\n');

    return {
      capabilityId: entry.id,
      contentHash: entry.contentHash,
      provenanceSource: entry.source,
      trustScore: trustEval.score,
      trustChain: trustEval.chain,
      tier,
      isQuarantined: quarantine.quarantined,
      quarantineReason: quarantine.reason,
      reputationScore: reputation.score,
      totalRuns: reputation.totalRuns,
      successRate,
      declaredBlastRadius: entry.blastRadius,
      explanationText,
    };
  }

  public audit(): readonly CapabilityAuditEntry[] {
    const pinnedNodes = this.profile
      .listNodes()
      .filter((n) => n.type === 'pinned_capability');

    return pinnedNodes.map((node) => {
      const val = node.value as { id: string; contentHash: string };
      const capId = val.id;
      const receipts = this.probation.getReceipts(capId);
      const tier = this.probation.getCapabilityTier(capId);
      const quarantined = this.probation.isQuarantined(capId).quarantined;

      return {
        capabilityId: capId,
        tier,
        contentHash: val.contentHash,
        receiptsCount: receipts.length,
        quarantined,
      };
    });
  }
}
