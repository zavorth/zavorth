import path from 'node:path';
import type {
  OnboardingJourneyChannelEvidence,
  OnboardingJourneyEvidence,
  OnboardingJourneyEvidencePort,
  OnboardingScope,
} from '../../domain/onboarding/contracts/OnboardingJourneyContracts.js';
import { ProviderDoctorService } from '../../domain/providers/application/services/ProviderDoctorService.js';
import { inspectSecurityOperationalPreset } from '../../domain/security/SecurityOperationalPreset.js';
import { FirstRunPersonalizationService } from './FirstRunPersonalizationService.js';
import { logger } from '../../ai-gateway/shared/utils/logger.js';
import { CHANNEL_IDS } from '../../domain/channels/catalog/ChannelIdentifiers.js';
import { IntegrationInstallerService } from '../../domain/ecosystem/application/IntegrationInstallerService.js';
import { IntegrationHealthService } from '../../domain/ecosystem/application/IntegrationHealthService.js';

type ProviderDoctorLike = Pick<ProviderDoctorService, 'inspect'>;
type PersonalizationLike = Pick<FirstRunPersonalizationService, 'getStatus'>;

export type LocalOnboardingJourneyEvidenceAdapterOptions = {
  projectRoot?: string;
  providerDoctor?: ProviderDoctorLike;
  personalization?: PersonalizationLike;
  channelInstaller?: IntegrationInstallerService;
  channelHealth?: Pick<IntegrationHealthService, 'buildDoctorSnapshot'>;
};

export class LocalOnboardingJourneyEvidenceAdapter implements OnboardingJourneyEvidencePort {
  private readonly projectRoot: string;
  private readonly providerDoctor: ProviderDoctorLike;
  private readonly personalization: PersonalizationLike;
  private readonly channelInstaller: IntegrationInstallerService;
  private readonly channelHealth: Pick<IntegrationHealthService, 'buildDoctorSnapshot'>;

  constructor(options: LocalOnboardingJourneyEvidenceAdapterOptions = {}) {
    this.projectRoot = path.resolve(options.projectRoot || process.cwd());
    this.providerDoctor = options.providerDoctor || new ProviderDoctorService();
    this.personalization = options.personalization || new FirstRunPersonalizationService({
      projectRoot: this.projectRoot,
    });
    this.channelInstaller = options.channelInstaller || new IntegrationInstallerService();
    this.channelHealth = options.channelHealth || new IntegrationHealthService({
      installerService: this.channelInstaller,
    });
  }

  public inspect(scope: OnboardingScope): OnboardingJourneyEvidence {
    if (!isHostScope(scope)) {
      return unavailableScopedEvidence();
    }
    return {
      channels: this.inspectChannels(),
      provider: this.inspectProvider(),
      security: this.inspectSecurity(),
      personalization: this.inspectPersonalization(),
    };
  }

  private inspectChannels(): OnboardingJourneyChannelEvidence {
    const result: OnboardingJourneyChannelEvidence = {
      configuredChannelIds: [],
      readyChannelIds: [],
      healthyChannelIds: [],
      attentionChannelIds: [],
      evidenceRefs: [],
    };

    for (const channelId of Object.values(CHANNEL_IDS)) {
      try {
        const doctor = this.channelHealth.buildDoctorSnapshot(channelId);
        if (doctor.configured) {
          result.configuredChannelIds.push(channelId);
          result.evidenceRefs.push(`channel-configured:${channelId}`);
        }
        if (doctor.binding.status === 'ready') {
          result.readyChannelIds.push(channelId);
          result.evidenceRefs.push(`channel-ready:${channelId}`);
        }
        if (doctor.probe?.status === 'ok') {
          result.healthyChannelIds.push(channelId);
          result.evidenceRefs.push(`channel-probe:${channelId}`);
        }
        if (doctor.status !== 'ok' || doctor.binding.status !== 'ready') {
          result.attentionChannelIds.push(channelId);
        }
      } catch {
        result.attentionChannelIds.push(channelId);
        result.evidenceRefs.push(`channel-evidence-unavailable:${channelId}`);
      }
    }
    return result;
  }

  private inspectProvider(): OnboardingJourneyEvidence['provider'] {
    try {
      const report = this.providerDoctor.inspect();
      const activeProvider = cleanOptionalText(report.activeProviderName);
      const activeModel = cleanOptionalText(report.activeModelName);
      const activeReady = report.readyProviders.some((entry) => (
        entry.id === activeProvider || entry.effectiveProviderName === activeProvider
      ));
      const ready = activeReady && activeModel !== null;
      const status = ready
        ? 'ready'
        : report.pendingConfigProviders.length > 0
          ? 'missing_auth'
          : report.probeProviders.length > 0
            ? 'needs_probe'
            : 'attention';
      return {
        ready,
        status,
        activeProvider,
        activeModel,
        readyProviderCount: report.readyProviders.length,
        evidenceRefs: ready && activeProvider ? [`provider:${activeProvider}`] : [],
      };
    } catch {
      logger.warn('[Onboarding Journey] provider evidence inspection failed; error details suppressed');
      return {
        ready: false,
        blocked: true,
        status: 'blocked',
        activeProvider: null,
        activeModel: null,
        readyProviderCount: 0,
        evidenceRefs: ['provider-evidence:unavailable'],
      };
    }
  }

  private inspectSecurity(): OnboardingJourneyEvidence['security'] {
    try {
      const inspection = inspectSecurityOperationalPreset({ projectRoot: this.projectRoot });
      const activePreset = inspection.state?.activePreset || null;
      return {
        ready: inspection.status === 'ready',
        activePreset,
        evidenceRefs: activePreset
          ? [`security-preset:${activePreset}`]
          : ['security-preset:missing'],
      };
    } catch {
      logger.warn('[Onboarding Journey] security evidence inspection failed; error details suppressed');
      return {
        ready: false,
        blocked: true,
        activePreset: null,
        evidenceRefs: ['security-evidence:unavailable'],
      };
    }
  }

  private inspectPersonalization(): OnboardingJourneyEvidence['personalization'] {
    try {
      const status = this.personalization.getStatus();
      return {
        ready: !status.pending,
        identityName: status.identityName,
        missingFields: [...status.missingUserFields],
        evidenceRefs: status.pending
          ? ['personalization:pending']
          : ['personalization:identity', 'personalization:user-profile'],
      };
    } catch {
      logger.warn('[Onboarding Journey] personalization evidence inspection failed; error details suppressed');
      return {
        ready: false,
        blocked: true,
        identityName: null,
        missingFields: [],
        evidenceRefs: ['personalization-evidence:unavailable'],
      };
    }
  }
}

function cleanOptionalText(value: unknown): string | null {
  const text = String(value ?? '').trim();
  if (!text || text === 'none' || text === 'unknown' || text === 'not configured') return null;
  return text;
}

function isHostScope(scope: OnboardingScope): boolean {
  return scope.subjectId === 'local-user' && scope.workspaceId === 'default';
}

function unavailableScopedEvidence(): OnboardingJourneyEvidence {
  return {
    channels: {
      configuredChannelIds: [],
      readyChannelIds: [],
      healthyChannelIds: [],
      attentionChannelIds: [],
      evidenceRefs: ['channel-evidence:scope-unavailable'],
    },
    provider: {
      ready: false,
      status: 'attention',
      activeProvider: null,
      activeModel: null,
      readyProviderCount: 0,
      evidenceRefs: ['provider-evidence:scope-unavailable'],
    },
    security: {
      ready: false,
      activePreset: null,
      evidenceRefs: ['security-evidence:scope-unavailable'],
    },
    personalization: {
      ready: false,
      identityName: null,
      missingFields: [],
      evidenceRefs: ['personalization-evidence:scope-unavailable'],
    },
  };
}
