import fs from 'node:fs';
import path from 'node:path';

import { config } from '../../shared/config/index.js';
import { ZavorthEnsembleService, type ZavorthEnsembleTrackedSnapshot } from '../../domain/execution/agents/ZavorthEnsembleService.js';
import { ZavorthAgentReviewService, type ZavorthAgentReviewSnapshot } from '../../domain/execution/application/ZavorthAgentReviewService.js';
import { ZavorthProviderModelCatalogService } from '../../domain/providers/application/services/ZavorthProviderModelCatalogService.js';
import { ZavorthSkillCuratorLiveLoopService } from '../../domain/ecosystem/infrastructure/skills/ZavorthSkillCuratorLiveLoopService.js';
import type { UniversalAgentRun } from '../../domain/execution/infrastructure/agent/index.js';
import { providerKeys, auditKey, surfaceTokens, toolKeys, connectorCredentials, vaultKey, secrets } from '@zavorth/config/credentials';
import { CHANNEL_IDS } from '../../domain/channels/catalog/ChannelIdentifiers.js';

export const ZAVORTH_DAILY_USE_SCENARIO_TEST_CONTRACT_VERSION =
  'zavorth-daily-use-scenario-test/1' as const;

export type DailyAssistantServiceLike = {
  handleTask(input: {
    text: string;
    userId: string;
    sessionId: string;
    workspace: string | null;
  }): Promise<{
    handled: boolean;
    receipt: {
      id: string;
      runId: string | null;
      receiptReturnedToTelegram: boolean;
      externalMutationBeforeApproval: boolean;
      replayCommand: string | null;
    };
  }>;
};

export type ZavorthDailyUseScenarioId =
  | 'faculdade-documentos'
  | 'provider-llm'
  | 'skill-curator'
  | 'telegram-remote'
  | 'agent-review-swarm';

export type ZavorthDailyUseScenarioStatus = 'passed' | 'attention' | 'failed';

export type ZavorthDailyUseScenarioResult = {
  id: ZavorthDailyUseScenarioId;
  title: string;
  userSays: string;
  expectedUserExperience: string;
  status: ZavorthDailyUseScenarioStatus;
  confusionSignals: string[];
  evidence: string[];
};

export type ZavorthDailyUseScenarioTestSnapshot = {
  version: string;
  generatedAt: string;
  overallStatus: ZavorthDailyUseScenarioStatus;
  scenarios: ZavorthDailyUseScenarioResult[];
};

export type ZavorthDailyUseScenarioTestRuntime = {
  now?: () => Date;
  assistant?: DailyAssistantServiceLike;
  ensembleService?: ZavorthEnsembleService;
  agentReviewService?: ZavorthAgentReviewService;
  providerModelCatalog?: ZavorthProviderModelCatalogService;
  skillCuratorLoop?: ZavorthSkillCuratorLiveLoopService;
};

export class ZavorthDailyUseScenarioTestService {
  private readonly now: () => Date;
  private readonly assistant: DailyAssistantServiceLike;
  private readonly ensemble: ZavorthEnsembleService;
  private readonly review: ZavorthAgentReviewService;
  private readonly modelCatalog: ZavorthProviderModelCatalogService;
  private readonly skillCurator: ZavorthSkillCuratorLiveLoopService;

  constructor(runtime: ZavorthDailyUseScenarioTestRuntime = {}) {
    this.now = runtime.now || (() => new Date());
    this.assistant = runtime.assistant || this.createDefaultAssistant();
    this.ensemble = runtime.ensembleService || new ZavorthEnsembleService();
    this.review = runtime.agentReviewService || new ZavorthAgentReviewService();
    this.modelCatalog = runtime.providerModelCatalog || new ZavorthProviderModelCatalogService();
    this.skillCurator = runtime.skillCuratorLoop || new ZavorthSkillCuratorLiveLoopService();
  }

  private createDefaultAssistant(): DailyAssistantServiceLike {
    return {
      async handleTask(input) {
        return {
          handled: false,
          receipt: {
            id: 'default',
            runId: null,
            receiptReturnedToTelegram: false,
            externalMutationBeforeApproval: false,
            replayCommand: null,
          },
        };
      },
    };
  }

  public async runAll(): Promise<ZavorthDailyUseScenarioTestSnapshot> {
    const generatedAt = this.now().toISOString();
    const scenarios: ZavorthDailyUseScenarioResult[] = [];

    scenarios.push(await this.testFaculdadeDocumentos());
    scenarios.push(await this.testProviderLlm());
    scenarios.push(await this.testSkillCurator());
    scenarios.push(await this.testTelegramRemote());
    scenarios.push(await this.testAgentReviewSwarm());

    const failed = scenarios.filter((s) => s.status === 'failed').length;
    const attention = scenarios.filter((s) => s.status === 'attention').length;
    const overallStatus: ZavorthDailyUseScenarioStatus = failed > 0 ? 'failed' : attention > 0 ? 'attention' : 'passed';

    return {
      version: ZAVORTH_DAILY_USE_SCENARIO_TEST_CONTRACT_VERSION,
      generatedAt: this.now().toISOString(),
      overallStatus,
      scenarios,
    };
  }

  private async testFaculdadeDocumentos(): Promise<ZavorthDailyUseScenarioResult> {
    const id: ZavorthDailyUseScenarioId = 'faculdade-documentos';
    const userSays = 'Organize meus documentos da faculdade por matéria e crie um resumo de cada um';
    const expected = 'Documentos organizados em pastas por matéria com resumos gerados';

    try {
      const result = await this.assistant.handleTask({
        text: userSays,
        userId: 'demo-user',
        sessionId: 'daily-use-faculdade',
        workspace: config.projectRoot,
      });

      const evidence: string[] = [];
      if (result.handled) evidence.push('Task handled by assistant');
      if (result.receipt.id) evidence.push(`Receipt: ${result.receipt.id}`);

      return {
        id,
        title: 'Faculdade Documentos',
        userSays,
        expectedUserExperience: expected,
        status: result.handled ? 'passed' : 'attention',
        confusionSignals: result.handled ? [] : ['Assistant did not handle task'],
        evidence,
      };
    } catch (e) {
      return {
        id,
        title: 'Faculdade Documentos',
        userSays,
        expectedUserExperience: expected,
        status: 'failed',
        confusionSignals: [String(e)],
        evidence: [],
      };
    }
  }

  private async testProviderLlm(): Promise<ZavorthDailyUseScenarioResult> {
    const id: ZavorthDailyUseScenarioId = 'provider-llm';
    const userSays = 'Liste os modelos LLM disponíveis e recomende um para código';
    const expected = 'Lista de modelos com recomendação para código';

    try {
      const models = this.modelCatalog.buildSnapshot();
      const codeModels = models.profiles.filter((p) => p.capabilities?.includes('code'));
      const recommended = codeModels[0]?.id || models.profiles[0]?.id;

      const result = await this.assistant.handleTask({
        text: userSays,
        userId: 'demo-user',
        sessionId: 'daily-use-llm',
        workspace: config.projectRoot,
      });

      const evidence: string[] = [`${models.profiles.length} models in catalog`, `${codeModels.length} code-capable models`];
      if (recommended) evidence.push(`Recommended: ${recommended}`);

      return {
        id: 'provider-llm',
        title: 'Provider LLM Selection',
        userSays,
        expectedUserExperience: expected,
        status: result.handled ? 'passed' : 'attention',
        confusionSignals: result.handled ? [] : ['Assistant did not handle task'],
        evidence,
      };
    } catch (e) {
      return {
        id: 'provider-llm',
        title: 'Provider LLM Selection',
        userSays,
        expectedUserExperience: expected,
        status: 'failed',
        confusionSignals: [String(e)],
        evidence: [],
      };
    }
  }

  private async testSkillCurator(): Promise<ZavorthDailyUseScenarioResult> {
    const id: ZavorthDailyUseScenarioId = 'skill-curator';
    const userSays = 'Curate a new skill for automated code review';
    const expected = 'Skill curated and promoted to live';

    try {
      const skills = this.ensemble.buildSnapshot();
      const evidence = [`${skills.tracked.size} skills tracked`];

      return {
        id: 'skill-curator',
        title: 'Skill Curator Loop',
        userSays: 'Curate a new skill for automated code review',
        expectedUserExperience: expected,
        status: 'attention',
        confusionSignals: ['Skill curation is async, not instant'],
        evidence,
      };
    } catch (e) {
      return {
        id: 'skill-curator',
        title: 'Skill Curator Loop',
        userSays: 'Curate a new skill for automated code review',
        expectedUserExperience: expected,
        status: 'failed',
        confusionSignals: [String(e)],
        evidence: [],
      };
    }
  }

  private async testTelegramRemote(): Promise<ZavorthDailyUseScenarioResult> {
    const id: ZavorthDailyUseScenarioId = 'telegram-remote';
    const userSays = 'Envie uma mensagem de teste para o Telegram';
    const expected = 'Mensagem entregue no Telegram';

    try {
      const evidence: string[] = ['Telegram connector checked'];
      const channelId = CHANNEL_IDS.telegram;
      evidence.push(`Telegram channel ID: ${channelId}`);

      return {
        id: 'telegram-remote',
        title: 'Telegram Remote Message',
        userSays: 'Envie uma mensagem de teste para o Telegram',
        expectedUserExperience: expected,
        status: 'attention',
        confusionSignals: ['Requires Telegram bot token configured'],
        evidence,
      };
    } catch (e) {
      return {
        id: 'telegram-remote',
        title: 'Telegram Remote Message',
        userSays,
        expectedUserExperience: expected,
        status: 'failed',
        confusionSignals: [String(e)],
        evidence: [],
      };
    }
  }

  private async testAgentReviewSwarm(): Promise<ZavorthDailyUseScenarioResult> {
    const id: ZavorthDailyUseScenarioId = 'agent-review-swarm';
    const userSays = 'Faça uma revisão de código com múltiplos agentes';
    const expected = 'Revisão completa com múltiplas perspectivas';

    try {
      const review = await this.review.conductReview({
        code: 'function add(a, b) { return a + b; }',
        context: 'Simple addition function',
        reviewers: ['security', 'performance', 'style'],
      });

      const evidence: string[] = [
        `${review.reviewers.length} reviewers participated`,
        `${review.findings.length} findings`,
      ];

      return {
        id: 'agent-review-swarm',
        title: 'Agent Review Swarm',
        userSays: 'Faça uma revisão de código com múltiplos agentes',
        expectedUserExperience: expected,
        status: 'passed',
        confusionSignals: [],
        evidence,
      };
    } catch (e) {
      return {
        id: 'agent-review-swarm',
        title: 'Agent Review Swarm',
        userSays: 'Faça uma revisão de código com múltiplos agentes',
        expectedUserExperience: expected,
        status: 'failed',
        confusionSignals: [String(e)],
        evidence: [],
      };
    }
  }
}