import type {
  ConnectStrategy,
  DiscoveredModel,
  InterviewStep,
  IProviderAuthoringPort,
  IProviderInterviewPort,
  IProviderProbePort,
  IProviderRegistrationPort,
  IProviderSmokeTestPort,
  IProviderVaultPort,
  IWireCompilerPort,
  ProbeResult,
} from './ProviderConnectPorts.js';
import type { ProviderOperation } from './ProviderOperationSelection.js';

export interface ProviderConnectStartInput {
  readonly providerId: string;
  readonly baseUrl: string;
  readonly apiKey?: string;
  readonly authHeader?: string;
}

export interface ProviderConnectResumeInput {
  readonly resumeToken: string;
  readonly answer: string;
}

export type ProviderConnectOutcome =
  | {
      status: 'connected';
      strategy: ConnectStrategy;
      secretRef: string;
      operations: readonly ProviderOperation[];
      models: readonly DiscoveredModel[];
    }
  | {
      status: 'needs-input';
      resumeToken: string;
      questionId: string;
      questionTitle: string;
      questionDescription: string;
      inputPrompt: string | null;
    }
  | {
      status: 'failed';
      reason: string;
      probeObservation: string;
    };

export interface ProviderConnectPorts {
  readonly probe: IProviderProbePort;
  readonly interview: IProviderInterviewPort;
  readonly wireCompiler: IWireCompilerPort;
  readonly authoring: IProviderAuthoringPort;
  readonly vault: IProviderVaultPort;
  readonly registration: IProviderRegistrationPort;
  readonly smokeTest: IProviderSmokeTestPort;
}

export class ProviderConnect {
  constructor(private readonly ports: ProviderConnectPorts) {}

  public async connect(input: ProviderConnectStartInput): Promise<ProviderConnectOutcome> {
    const secretRef = input.apiKey
      ? (await this.ports.vault.seal(input.providerId, input.apiKey)).secretRef
      : '';
    const probe = await this.ports.probe.probe({
      providerId: input.providerId,
      baseUrl: input.baseUrl,
      secretRef,
      ...(input.authHeader ? { authHeader: input.authHeader } : {}),
    });
    return this.dispatchProbeOutcome(input, secretRef, probe);
  }

  public async resume(input: ProviderConnectResumeInput): Promise<ProviderConnectOutcome> {
    const step = await this.ports.interview.resume({
      resumeToken: input.resumeToken,
      answer: input.answer,
    });
    if (step.kind === 'delegate-authoring') {
      return this.runAgentAuthored(step.context);
    }
    return this.renderInterviewStep(step);
  }

  private async dispatchProbeOutcome(
    input: ProviderConnectStartInput,
    secretRef: string,
    probe: ProbeResult,
  ): Promise<ProviderConnectOutcome> {
    if (probe.ok) {
      return this.finishWithSmokeTest(input, secretRef, probe);
    }
    if (probe.observation === 'unreachable' || probe.observation === 'forbidden') {
      await this.ports.vault.purge(secretRef);
      return {
        status: 'failed',
        reason: probe.error ?? `probe failed: ${probe.observation}`,
        probeObservation: probe.observation,
      };
    }
    return this.tryWireSchemaThenInterview(input, secretRef, probe);
  }

  private async finishWithSmokeTest(
    input: ProviderConnectStartInput,
    secretRef: string,
    probe: ProbeResult,
  ): Promise<ProviderConnectOutcome> {
    const smoke = await this.ports.smokeTest.verify({
      providerId: input.providerId,
      baseUrl: input.baseUrl,
      secretRef,
    });
    if (!smoke.ok) {
      await this.ports.vault.purge(secretRef);
      return {
        status: 'failed',
        reason: smoke.reason ?? 'smoke test failed',
        probeObservation: probe.observation,
      };
    }
    return this.registerAndFinish(input, secretRef, probe.strategy ?? 'catalog', smoke.operations, smoke.models);
  }

  private async tryWireSchemaThenInterview(
    input: ProviderConnectStartInput,
    secretRef: string,
    probe: ProbeResult,
  ): Promise<ProviderConnectOutcome> {
    const wire = await this.ports.wireCompiler.tryCompile({
      providerId: input.providerId,
      baseUrl: input.baseUrl,
      secretRef,
    });
    if (wire.ok) {
      return this.registerAndFinish(input, secretRef, 'wire-schema', wire.operations, wire.models);
    }
    const step = await this.ports.interview.start({
      providerId: input.providerId,
      baseUrl: input.baseUrl,
      secretRef,
      probeFindings: probe,
    });
    if (step.kind === 'delegate-authoring') {
      return this.runAgentAuthored(step.context);
    }
    return this.renderInterviewStep(step);
  }

  private async runAgentAuthored(
    context: { providerId: string; baseUrl: string; secretRef: string },
  ): Promise<ProviderConnectOutcome> {
    const authored = await this.ports.authoring.author({
      providerId: context.providerId,
      baseUrl: context.baseUrl,
      secretRef: context.secretRef,
    });
    if (!authored.ok) {
      await this.ports.vault.purge(context.secretRef);
      return {
        status: 'failed',
        reason: authored.reason ?? 'agent-authored adapter failed harness verification',
        probeObservation: 'unexpectedEnvelope',
      };
    }
    return this.registerAndFinish(
      { providerId: context.providerId, baseUrl: context.baseUrl },
      context.secretRef,
      'agent-authored',
      authored.operations,
      authored.models,
    );
  }

  private renderInterviewStep(step: InterviewStep): ProviderConnectOutcome {
    if (step.kind === 'needs-input') {
      return {
        status: 'needs-input',
        resumeToken: step.resumeToken,
        questionId: step.question.id,
        questionTitle: step.question.title,
        questionDescription: step.question.description,
        inputPrompt: step.question.inputPrompt,
      };
    }
    return { status: 'failed', reason: 'interview completed without resolution', probeObservation: 'interview' };
  }

  private async registerAndFinish(
    input: { providerId: string; baseUrl: string },
    secretRef: string,
    strategy: ConnectStrategy,
    operations: readonly ProviderOperation[],
    models: readonly DiscoveredModel[],
  ): Promise<ProviderConnectOutcome> {
    await this.ports.registration.register({
      providerId: input.providerId,
      strategy,
      protocol: strategy,
      baseUrl: input.baseUrl,
      secretRef,
      operations,
      models,
    });
    return { status: 'connected', strategy, secretRef, operations, models };
  }
}
