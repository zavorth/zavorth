import path from 'node:path';
import { applySecurityOperationalPreset } from '../../../security/SecurityOperationalPreset.js';
import { setLearningRuntimeMode } from '../../../governance/application/ZavorthLearningRuntimePolicy.js';
import type {
  OnboardingLinkedProvider,
  OnboardingProfileId,
  OnboardingSnapshotView,
  OnboardingSurface,
} from '../../contracts/OnboardingContracts.js';
import type { OnboardingLifecycleAggregate } from '../../domain/aggregates/OnboardingLifecycleAggregate.js';
import type { IOnboardingRepository } from '../../domain/repositories/IOnboardingRepository.js';
import { JsonOnboardingRepository } from '../../infrastructure/persistence/JsonOnboardingRepository.js';
import {
  type DiscoveredProviderReport,
  ProviderMeshDiscoveryService,
} from '../../domain/services/ProviderMeshDiscoveryService.js';
import {
  type DiscoveredPluginDescriptor,
  PluginMeshDiscoveryService,
} from '../../domain/services/PluginMeshDiscoveryService.js';

export type OnboardingApplicationServiceOptions = {
  projectRoot?: string;
  repository?: IOnboardingRepository;
  providerDiscovery?: ProviderMeshDiscoveryService;
  pluginDiscovery?: PluginMeshDiscoveryService;
  now?: () => Date;
};

export class OnboardingApplicationService {
  private readonly projectRoot: string;
  private readonly repository: IOnboardingRepository;
  private readonly providerDiscovery: ProviderMeshDiscoveryService;
  private readonly pluginDiscovery: PluginMeshDiscoveryService;
  private readonly now: () => Date;

  constructor(options: OnboardingApplicationServiceOptions = {}) {
    this.projectRoot = path.resolve(options.projectRoot || process.cwd());
    this.now = options.now || (() => new Date());
    this.repository =
      options.repository ||
      new JsonOnboardingRepository({
        projectRoot: this.projectRoot,
        now: this.now,
      });
    this.providerDiscovery =
      options.providerDiscovery ||
      new ProviderMeshDiscoveryService({
        projectRoot: this.projectRoot,
        now: this.now,
      });
    this.pluginDiscovery =
      options.pluginDiscovery ||
      new PluginMeshDiscoveryService({
        projectRoot: this.projectRoot,
      });
  }

  public needsOnboarding(userId = 'local-user'): boolean {
    const aggregate = this.repository.loadSync(userId);
    return !aggregate.isCompleted();
  }

  public getSnapshot(userId = 'local-user'): OnboardingSnapshotView {
    const aggregate = this.repository.loadSync(userId);
    return aggregate.toSnapshot();
  }

  public async discoverProviders(): Promise<DiscoveredProviderReport> {
    return this.providerDiscovery.discover();
  }

  public async discoverPlugins(): Promise<DiscoveredPluginDescriptor[]> {
    return this.pluginDiscovery.discover();
  }

  public async autoLinkBestProvider(userId = 'local-user'): Promise<OnboardingSnapshotView | null> {
    const report = await this.discoverProviders();
    if (!report.recommended) {
      return null;
    }

    const provider: OnboardingLinkedProvider = {
      providerId: report.recommended.id,
      modelId: report.recommended.detectedModel || null,
      configuredAt: this.now().toISOString(),
      source: report.recommended.source,
    };

    return this.linkProvider({ userId, provider });
  }

  public start(params: { userId?: string; surface?: OnboardingSurface; language?: string } = {}): OnboardingSnapshotView {
    const userId = params.userId || 'local-user';
    const aggregate = this.repository.loadSync(userId);
    aggregate.start(params.surface, params.language);
    this.repository.saveSync(aggregate, userId);
    return aggregate.toSnapshot();
  }

  public selectProfile(params: { userId?: string; profileId: string }): OnboardingSnapshotView {
    const userId = params.userId || 'local-user';
    const aggregate = this.repository.loadSync(userId);
    aggregate.selectProfile(params.profileId);
    this.repository.saveSync(aggregate, userId);
    return aggregate.toSnapshot();
  }

  public linkProvider(params: { userId?: string; provider: OnboardingLinkedProvider }): OnboardingSnapshotView {
    const userId = params.userId || 'local-user';
    const aggregate = this.repository.loadSync(userId);
    aggregate.linkProvider(params.provider);
    this.repository.saveSync(aggregate, userId);
    return aggregate.toSnapshot();
  }

  public complete(params: {
    userId?: string;
    profileId?: OnboardingProfileId;
    surface?: OnboardingSurface;
    language?: string;
    allowLearning?: boolean;
    applySecurityPreset?: boolean;
  } = {}): OnboardingSnapshotView {
    const userId = params.userId || 'local-user';
    const aggregate = this.repository.loadSync(userId);
    aggregate.complete({
      profileId: params.profileId,
      surface: params.surface,
      language: params.language,
      allowLearning: params.allowLearning,
    });

    this.applyPolicySideEffects(aggregate, userId, params.applySecurityPreset !== false);
    this.repository.saveSync(aggregate, userId);
    return aggregate.toSnapshot();
  }

  public skip(userId = 'local-user'): OnboardingSnapshotView {
    const aggregate = this.repository.loadSync(userId);
    aggregate.skip();
    this.applyPolicySideEffects(aggregate, userId, true);
    this.repository.saveSync(aggregate, userId);
    return aggregate.toSnapshot();
  }

  public reset(userId = 'local-user'): OnboardingSnapshotView {
    const aggregate = this.repository.loadSync(userId);
    aggregate.reset();
    this.repository.saveSync(aggregate, userId);
    return aggregate.toSnapshot();
  }

  private applyPolicySideEffects(
    aggregate: OnboardingLifecycleAggregate,
    userId: string,
    applySecurityPreset: boolean,
  ): void {
    if (applySecurityPreset) {
      try {
        const posture = aggregate.Posture?.DailyMode || 'personal';
        applySecurityOperationalPreset({
          preset: posture,
          projectRoot: this.projectRoot,
          appliedBy: 'onboarding-application-service',
          now: this.now,
        });
      } catch {
        // Safe operational fallback: security preset failure does not break aggregate persistence
      }
    }

    try {
      setLearningRuntimeMode(aggregate.AllowLearning ? 'autonomous' : 'governed', {
        projectRoot: this.projectRoot,
        now: this.now,
        userId,
      });
    } catch {
      // Safe operational fallback
    }
  }
}
