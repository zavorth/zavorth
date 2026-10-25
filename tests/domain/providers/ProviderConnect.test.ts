import { describe, expect, it, beforeEach } from '@jest/globals';
import { ProviderConnect } from '../../../src/domain/providers/application/services/ProviderConnect.js';
import type {
  InterviewStep,
  IProviderAuthoringPort,
  IProviderInterviewPort,
  IProviderProbePort,
  IProviderRegistrationPort,
  IProviderSmokeTestPort,
  IProviderVaultPort,
  IWireCompilerPort,
  ProbeResult,
} from '../../../src/domain/providers/application/services/ProviderConnectPorts.js';

type ProbeCall = { providerId: string; baseUrl: string; secretRef: string };
type RegisterCall = { providerId: string; strategy: string; secretRef: string; operations: string[] };
type PurgeCall = string;

function createOkProbe(observation: string = 'okCompatible'): ProbeResult {
  return { ok: true, observation: observation as ProbeResult['observation'], strategy: 'catalog', protocol: 'openai_compatible', statusCode: 200, error: null };
}

function createFailingProbe(observation: ProbeResult['observation'], error: string): ProbeResult {
  return { ok: false, observation, strategy: null, protocol: null, statusCode: 400, error };
}

function createMockPorts(overrides?: Partial<MockPortOverrides>) {
  const calls = {
    probe: [] as ProbeCall[],
    register: [] as RegisterCall[],
    purge: [] as PurgeCall[],
    resumeCount: 0,
  };
  const vault: IProviderVaultPort = {
    seal: async (providerId: string, _apiKey: string) => {
      void providerId;
      return { secretRef: 'secret-ref-test' };
    },
    purge: async (secretRef: string) => {
      calls.purge.push(secretRef);
    },
  };
  const probe: IProviderProbePort = {
    probe: async (input) => {
      calls.probe.push({ providerId: input.providerId, baseUrl: input.baseUrl, secretRef: input.secretRef });
      return overrides?.probeResult ?? createOkProbe();
    },
  };
  const smokeTest: IProviderSmokeTestPort = {
    verify: async () =>
      overrides?.smokeResult ?? {
        ok: true,
        operations: ['text' as const],
        models: [{ id: 'test-model', operations: ['text' as const] }],
        reason: null,
      },
  };
  const wireCompiler: IWireCompilerPort = {
    tryCompile: async () =>
      overrides?.wireResult ?? { ok: false, operations: [], models: [], reason: 'wire compile not supported' },
  };
  const interview: IProviderInterviewPort = {
    start: async () => overrides?.interviewStart ?? { kind: 'completed' as const },
    resume: async (input) => {
      calls.resumeCount += 1;
      void input;
      return overrides?.interviewResume ?? { kind: 'completed' as const };
    },
  };
  const authoring: IProviderAuthoringPort = {
    author: async () =>
      overrides?.authoringResult ?? { ok: true, operations: ['text' as const], models: [{ id: 'authored-model', operations: ['text' as const] }], reason: null },
  };
  const registration: IProviderRegistrationPort = {
    register: async (input) => {
      calls.register.push({
        providerId: input.providerId,
        strategy: input.strategy,
        secretRef: input.secretRef,
        operations: [...input.operations],
      });
    },
  };
  return { ports: { probe, interview, wireCompiler, authoring, vault, registration, smokeTest }, calls };
}

interface MockPortOverrides {
  probeResult?: ProbeResult;
  smokeResult?: { ok: boolean; operations: readonly ('text' | 'image' | 'video' | 'speech' | 'transcription' | 'music' | 'embedding')[]; models: readonly { id: string; operations: readonly ('text' | 'image' | 'video' | 'speech' | 'transcription' | 'music' | 'embedding')[] }[]; reason: string | null };
  wireResult?: { ok: boolean; operations: readonly ('text' | 'image' | 'video' | 'speech' | 'transcription' | 'music' | 'embedding')[]; models: readonly { id: string; operations: readonly ('text' | 'image' | 'video' | 'speech' | 'transcription' | 'music' | 'embedding')[] }[]; reason: string | null };
  interviewStart?: InterviewStep;
  interviewResume?: InterviewStep;
  authoringResult?: { ok: boolean; operations: readonly ('text' | 'image' | 'video' | 'speech' | 'transcription' | 'music' | 'embedding')[]; models: readonly { id: string; operations: readonly ('text' | 'image' | 'video' | 'speech' | 'transcription' | 'music' | 'embedding')[] }[]; reason: string | null };
}

describe('ProviderConnect', () => {
  let baseInput: { providerId: string; baseUrl: string; apiKey: string };

  beforeEach(() => {
    baseInput = { providerId: 'test-provider', baseUrl: 'https://api.test.com/v1', apiKey: 'test-key' };
  });

  describe('strategy: catalog (known OpenAI-compatible)', () => {
    it('connects via catalog when probe and smoke test pass', async () => {
      const { ports, calls } = createMockPorts();
      const service = new ProviderConnect(ports);
      const outcome = await service.connect(baseInput);
      expect(outcome.status).toBe('connected');
      if (outcome.status === 'connected') {
        expect(outcome.strategy).toBe('catalog');
        expect(outcome.secretRef).toBe('secret-ref-test');
        expect(outcome.operations).toEqual(['text']);
      }
      expect(calls.register).toHaveLength(1);
      expect(calls.register[0]?.strategy).toBe('catalog');
      expect(calls.purge).toHaveLength(0);
    });

    it('purges the vault secret when smoke test fails', async () => {
      const { ports, calls } = createMockPorts({
        smokeResult: { ok: false, operations: [], models: [], reason: 'endpoint returned 500' },
      });
      const service = new ProviderConnect(ports);
      const outcome = await service.connect(baseInput);
      expect(outcome.status).toBe('failed');
      expect(calls.purge).toHaveLength(1);
      expect(calls.purge[0]).toBe('secret-ref-test');
      expect(calls.register).toHaveLength(0);
    });
  });

  describe('strategy: wire-schema (non-standard envelope)', () => {
    it('falls back to wire compiler when probe detects non-JSON', async () => {
      const { ports, calls } = createMockPorts({
        probeResult: createFailingProbe('nonJson', 'content-type was text/html'),
        wireResult: {
          ok: true,
          operations: ['text'],
          models: [{ id: 'wire-model', operations: ['text'] }],
          reason: null,
        },
      });
      const service = new ProviderConnect(ports);
      const outcome = await service.connect(baseInput);
      expect(outcome.status).toBe('connected');
      if (outcome.status === 'connected') {
        expect(outcome.strategy).toBe('wire-schema');
      }
      expect(calls.register[0]?.strategy).toBe('wire-schema');
    });
  });

  describe('strategy: agent-authored (LLM writes the adapter)', () => {
    it('routes to authoring when interview delegates', async () => {
      const { ports, calls } = createMockPorts({
        probeResult: createFailingProbe('unexpectedEnvelope', 'unknown response format'),
        interviewStart: {
          kind: 'delegate-authoring',
          context: { providerId: baseInput.providerId, baseUrl: baseInput.baseUrl, secretRef: 'secret-ref-test' },
        },
      });
      const service = new ProviderConnect(ports);
      const outcome = await service.connect(baseInput);
      expect(outcome.status).toBe('connected');
      if (outcome.status === 'connected') {
        expect(outcome.strategy).toBe('agent-authored');
      }
      expect(calls.register[0]?.strategy).toBe('agent-authored');
    });

    it('purges the vault when agent-authored harness fails', async () => {
      const { ports, calls } = createMockPorts({
        probeResult: createFailingProbe('unexpectedEnvelope', 'unknown response format'),
        interviewStart: {
          kind: 'delegate-authoring',
          context: { providerId: baseInput.providerId, baseUrl: baseInput.baseUrl, secretRef: 'secret-ref-test' },
        },
        authoringResult: { ok: false, operations: [], models: [], reason: 'harness verification failed' },
      });
      const service = new ProviderConnect(ports);
      const outcome = await service.connect(baseInput);
      expect(outcome.status).toBe('failed');
      expect(calls.purge).toHaveLength(1);
      expect(calls.register).toHaveLength(0);
    });
  });

  describe('resume cycle (interview without duplicate probe)', () => {
    it('resumes from needs-input without re-running the probe', async () => {
      const question = {
        id: 'q-auth-header',
        title: 'Authentication header',
        description: 'What header does this API use?',
        inputPrompt: 'Enter the auth header:',
      };
      const { ports, calls } = createMockPorts({
        probeResult: createFailingProbe('authRejected', '401 unauthorized'),
        interviewStart: { kind: 'needs-input', resumeToken: 'resume-token-1', question },
        interviewResume: { kind: 'completed' },
      });
      const service = new ProviderConnect(ports);

      const first = await service.connect(baseInput);
      expect(first.status).toBe('needs-input');
      if (first.status === 'needs-input') {
        expect(first.resumeToken).toBe('resume-token-1');
        expect(first.questionTitle).toBe('Authentication header');
      }
      expect(calls.probe).toHaveLength(1);

      const second = await service.resume({ resumeToken: 'resume-token-1', answer: 'Authorization: Bearer' });
      expect(second.status).toBe('failed');
      expect(calls.probe).toHaveLength(1);
      expect(calls.resumeCount).toBe(1);
    });

    it('purges the vault when probe is unreachable', async () => {
      const { ports, calls } = createMockPorts({
        probeResult: createFailingProbe('unreachable', 'connection refused'),
      });
      const service = new ProviderConnect(ports);
      const outcome = await service.connect(baseInput);
      expect(outcome.status).toBe('failed');
      expect(calls.purge).toHaveLength(1);
      expect(calls.register).toHaveLength(0);
    });
  });
});
