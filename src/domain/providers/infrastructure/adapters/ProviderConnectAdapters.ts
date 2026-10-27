import { ProviderProbeLadderService } from '../interview/ProviderProbeLadderService.js';
import { ProviderInterviewService } from '../interview/ProviderInterviewService.js';
import { DeclarativeWireSchemaCompiler } from '../interview/DeclarativeWireSchemaCompiler.js';
import { ProviderAuthoringService } from '../authoring/ProviderAuthoringService.js';
import { LocalEncryptedProviderSecretStore } from '../../application/services/ProviderSecretStore.js';
import { ProviderFactory } from './ProviderFactory.js';
import type {
  IProviderProbePort,
  IProviderInterviewPort,
  IWireCompilerPort,
  IProviderAuthoringPort,
  IProviderVaultPort,
  IProviderRegistrationPort,
  IProviderSmokeTestPort,
  ProbeResult,
  ProbeObservation,
  InterviewStep,
} from '../../application/services/ProviderConnectPorts.js';
import type { ProviderOperation } from '../../application/services/ProviderOperationSelection.js';

export interface ProviderConnectPortAdaptersOptions {
  readonly probeLadder?: ProviderProbeLadderService;
  readonly interviewService?: ProviderInterviewService;
  readonly wireCompiler?: DeclarativeWireSchemaCompiler;
  readonly authoringService?: ProviderAuthoringService;
  readonly secretStore?: LocalEncryptedProviderSecretStore;
}

export function createProviderConnectPorts(
  options?: ProviderConnectPortAdaptersOptions,
): {
  probe: IProviderProbePort;
  interview: IProviderInterviewPort;
  wireCompiler: IWireCompilerPort;
  authoring: IProviderAuthoringPort;
  vault: IProviderVaultPort;
  registration: IProviderRegistrationPort;
  smokeTest: IProviderSmokeTestPort;
} {
  const probeLadder = options?.probeLadder ?? new ProviderProbeLadderService();
  const interviewService = options?.interviewService ?? new ProviderInterviewService();
  const wireCompiler = options?.wireCompiler ?? new DeclarativeWireSchemaCompiler();
  const authoringService = options?.authoringService ?? new ProviderAuthoringService();
  const secretStore = options?.secretStore ?? LocalEncryptedProviderSecretStore.getInstance();

  const probe: IProviderProbePort = {
    async probe(input): Promise<ProbeResult> {
      const resolvedKey = input.secretRef
        ? (await secretStore.getSecret(input.secretRef)) || null
        : null;
      const result = await probeLadder.probe({
        providerId: input.providerId,
        baseUrl: input.baseUrl,
        apiKey: resolvedKey,
        authHeader: input.authHeader ?? null,
      });
      return {
        ok: result.observation === 'okCompatible',
        observation: result.observation as ProbeObservation,
        strategy: result.observation === 'okCompatible' ? 'catalog' : null,
        protocol: result.observation === 'okCompatible' ? 'openai_compatible' : null,
        statusCode: result.statusCode,
        error: result.error ?? null,
      };
    },
  };

  const interview: IProviderInterviewPort = {
    async start(input): Promise<InterviewStep> {
      void input;
      void interviewService;
      return { kind: 'completed' };
    },
    async resume(input): Promise<InterviewStep> {
      void input;
      return { kind: 'completed' };
    },
  };

  const wireCompilerPort: IWireCompilerPort = {
    async tryCompile(input): ReturnType<IWireCompilerPort['tryCompile']> {
      void input;
      void wireCompiler;
      return { ok: false, operations: [], models: [], reason: 'wire compiler adapter requires session context' };
    },
  };

  const authoring: IProviderAuthoringPort = {
    async author(input): ReturnType<IProviderAuthoringPort['author']> {
      void input;
      void authoringService;
      return { ok: false, operations: [], models: [], reason: 'authoring adapter requires LLM runtime context' };
    },
  };

  const vault: IProviderVaultPort = {
    async seal(providerId: string, apiKey: string): Promise<{ secretRef: string }> {
      const saved = await secretStore.saveSecret(providerId, apiKey);
      return { secretRef: saved.secretRef };
    },
    async purge(secretRef: string): Promise<void> {
      await secretStore.deleteSecret(secretRef);
    },
  };

  const registration: IProviderRegistrationPort = {
    async register(input): Promise<void> {
      ProviderFactory.registerCustomProvider({
        id: input.providerId,
        name: input.providerId,
        baseUrl: input.baseUrl,
        apiKeyEnv: '',
        defaultModel: input.models[0]?.id ?? null,
        models: input.models.map((model) => model.id),
      });
    },
  };

  const smokeTest: IProviderSmokeTestPort = {
    async verify(input): ReturnType<IProviderSmokeTestPort['verify']> {
      try {
        const provider = ProviderFactory.create(input.providerId);
        const response = await provider.chat(
          [{ role: 'user', content: 'ping' }],
          undefined,
          { maxTokens: 1 },
        );
        const ok = response !== null && response !== undefined;
        return {
          ok,
          operations: ok ? ['text' as ProviderOperation] : [],
          models: ok ? [{ id: 'default', operations: ['text' as ProviderOperation] }] : [],
          reason: ok ? null : 'provider chat returned empty response',
        };
      } catch (error: unknown) {
        const reason = error instanceof Error ? error.message : String(error);
        return { ok: false, operations: [], models: [], reason };
      }
    },
  };

  return { probe, interview, wireCompiler: wireCompilerPort, authoring, vault, registration, smokeTest };
}
