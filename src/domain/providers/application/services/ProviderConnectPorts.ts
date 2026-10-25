import type { ProviderOperation } from './ProviderOperationSelection.js';

export type ProbeObservation =
  | 'okCompatible'
  | 'unreachable'
  | 'tlsFailure'
  | 'authRejected'
  | 'forbidden'
  | 'nonJson'
  | 'noModelListing'
  | 'unexpectedEnvelope';

export type ConnectStrategy = 'catalog' | 'native' | 'wire-schema' | 'agent-authored';

export type DiscoveredModel = {
  readonly id: string;
  readonly operations: readonly ProviderOperation[];
};

export type InterviewQuestion = {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly inputPrompt: string | null;
};

export type ProbeResult = {
  readonly ok: boolean;
  readonly observation: ProbeObservation;
  readonly strategy: ConnectStrategy | null;
  readonly protocol: string | null;
  readonly statusCode: number | null;
  readonly error: string | null;
};

export type SmokeTestResult = {
  readonly ok: boolean;
  readonly operations: readonly ProviderOperation[];
  readonly models: readonly DiscoveredModel[];
  readonly reason: string | null;
};

export type WireCompileResult = {
  readonly ok: boolean;
  readonly operations: readonly ProviderOperation[];
  readonly models: readonly DiscoveredModel[];
  readonly reason: string | null;
};

export type AuthoringResult = {
  readonly ok: boolean;
  readonly operations: readonly ProviderOperation[];
  readonly models: readonly DiscoveredModel[];
  readonly reason: string | null;
};

export type InterviewStep =
  | { kind: 'needs-input'; resumeToken: string; question: InterviewQuestion }
  | { kind: 'delegate-authoring'; context: { providerId: string; baseUrl: string; secretRef: string } }
  | { kind: 'completed' };

export interface IProviderProbePort {
  probe(input: {
    readonly providerId: string;
    readonly baseUrl: string;
    readonly secretRef: string;
    readonly authHeader?: string | null;
  }): Promise<ProbeResult>;
}

export interface IProviderInterviewPort {
  start(input: {
    readonly providerId: string;
    readonly baseUrl: string;
    readonly secretRef: string;
    readonly probeFindings: ProbeResult;
  }): Promise<InterviewStep>;
  resume(input: {
    readonly resumeToken: string;
    readonly answer: string;
  }): Promise<InterviewStep>;
}

export interface IWireCompilerPort {
  tryCompile(input: {
    readonly providerId: string;
    readonly baseUrl: string;
    readonly secretRef: string;
  }): Promise<WireCompileResult>;
}

export interface IProviderAuthoringPort {
  author(input: {
    readonly providerId: string;
    readonly baseUrl: string;
    readonly secretRef: string;
  }): Promise<AuthoringResult>;
}

export interface IProviderVaultPort {
  seal(providerId: string, apiKey: string): Promise<{ readonly secretRef: string }>;
  purge(secretRef: string): Promise<void>;
}

export interface IProviderRegistrationPort {
  register(input: {
    readonly providerId: string;
    readonly strategy: ConnectStrategy;
    readonly protocol: string;
    readonly baseUrl: string;
    readonly secretRef: string;
    readonly operations: readonly ProviderOperation[];
    readonly models: readonly DiscoveredModel[];
  }): Promise<void>;
}

export interface IProviderSmokeTestPort {
  verify(input: {
    readonly providerId: string;
    readonly baseUrl: string;
    readonly secretRef: string;
  }): Promise<SmokeTestResult>;
}
