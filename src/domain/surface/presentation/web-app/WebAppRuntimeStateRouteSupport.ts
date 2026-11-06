import * as http from 'http';
import { timingSafeEqual } from 'node:crypto';
import type {
  HybridMemoryRecallInput,
  HybridMemoryRecallResult,
  HybridMemorySourcesResult,
} from '../../../../contracts/memory/HybridMemoryContract.js';
import type {
  ZavorthExternalAgentAdapterKind,
  ZavorthExternalAgentIsolationKind,
  ZavorthExternalAgentNetworkMode,
} from '../../../../contracts/external/ZavorthExternalAgentGatewayContract.js';
import { logger } from '../../../../logger';
import { providerKeys, auditKey, surfaceTokens, toolKeys, connectorCredentials, vaultKey, secrets } from '@zavorth/config/credentials';

export type RuntimeRecord = Record<string, unknown>;

export type WebSessionContext = RuntimeRecord & {
  userId: string;
  sessionId: string;
  chatId?: string | null;
};

export type UiSurfaceHintsInput = {
  localControlEntry: string;
  localControlReady: boolean;
  telegramReady: boolean;
  discordReady: boolean;
  cliReady: boolean;
};

const EXTERNAL_AGENT_ADAPTERS = new Set<ZavorthExternalAgentAdapterKind>(['cli', 'http', 'acp', 'mcp']);
const EXTERNAL_AGENT_PROMPT_MODES = new Set(['stdin', 'arg', 'json']);
const EXTERNAL_AGENT_ISOLATION_KINDS = new Set<ZavorthExternalAgentIsolationKind | 'local'>([
  'local',
  'local-supervised',
  'wsl',
  'docker',
]);
const EXTERNAL_AGENT_NETWORK_MODES = new Set<ZavorthExternalAgentNetworkMode>(['disabled', 'local-only', 'profile']);

export type WebAppRuntimeStateRouteHelpers = {
  buildSessionContext: (sessionId: string) => WebSessionContext;
  isFullDetailRequested: (url: URL) => boolean;
  previewGatewayMemoryRecall: (input: HybridMemoryRecallInput) => Promise<HybridMemoryRecallResult>;
  listGatewayMemorySources: (
    input: Pick<HybridMemoryRecallInput, 'sessionId' | 'chatId' | 'userId' | 'platform' | 'workspaceHint'>,
  ) => Promise<HybridMemorySourcesResult>;
  buildRecallQueryFromSnapshot: (snapshot: RuntimeRecord | null | undefined) => string;
  buildLightweightStateResponse: (state: RuntimeRecord) => RuntimeRecord;
  buildProductMode: () => RuntimeRecord | null;
  buildUiSurfaceHints: (productMode: RuntimeRecord | null, input: UiSurfaceHintsInput) => RuntimeRecord | null;
  buildCanonicalStatePayload: (sessionId: string, options: RuntimeRecord) => Promise<RuntimeRecord>;
  isCanonicalSessionPlaneRoute: (pathname: string) => boolean;
};

export function asRecord(value: unknown): RuntimeRecord | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as RuntimeRecord) : null;
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

export function normalizeExternalAgentAdapter(value: unknown): ZavorthExternalAgentAdapterKind | null {
  const adapter = text(value);
  return EXTERNAL_AGENT_ADAPTERS.has(adapter as ZavorthExternalAgentAdapterKind)
    ? (adapter as ZavorthExternalAgentAdapterKind)
    : null;
}

export function normalizeExternalAgentPromptMode(value: unknown): 'stdin' | 'arg' | 'json' | null {
  const promptMode = text(value);
  return EXTERNAL_AGENT_PROMPT_MODES.has(promptMode) ? (promptMode as 'stdin' | 'arg' | 'json') : null;
}

export function normalizeExternalAgentIsolation(value: unknown): ZavorthExternalAgentIsolationKind | 'local' | null {
  const isolation = text(value);
  return EXTERNAL_AGENT_ISOLATION_KINDS.has(isolation as ZavorthExternalAgentIsolationKind | 'local')
    ? (isolation as ZavorthExternalAgentIsolationKind | 'local')
    : null;
}

export function normalizeExternalAgentNetwork(value: unknown): ZavorthExternalAgentNetworkMode | null {
  const network = text(value);
  return EXTERNAL_AGENT_NETWORK_MODES.has(network as ZavorthExternalAgentNetworkMode)
    ? (network as ZavorthExternalAgentNetworkMode)
    : null;
}

export function isExternalAgentApiApprovalRequested(body: RuntimeRecord | null | undefined): boolean {
  return body?.approved === true || body?.approvalGranted === true;
}

export function isExternalAgentApiApprovalAccepted(
  req: http.IncomingMessage,
  body: RuntimeRecord | null | undefined,
): boolean {
  if (!isExternalAgentApiApprovalRequested(body)) return false;
  const expected = text(
    surfaceTokens.externalAgentApprovalToken() || surfaceTokens.controlOperatorToken(),
  );
  if (expected.length < 16) return false;
  const provided = readHeaderValue(req, 'x-zavorth-operator-approval');
  return safeTokenEquals(provided, expected);
}

function readHeaderValue(req: http.IncomingMessage, name: string): string {
  const raw = req.headers[name.toLowerCase()];
  if (Array.isArray(raw)) return text(raw[0]);
  return text(raw);
}

function safeTokenEquals(provided: string, expected: string): boolean {
  if (!provided || !expected) return false;
  const left = Buffer.from(provided);
  const right = Buffer.from(expected);
  if (left.length !== right.length) return false;
  try {
    return timingSafeEqual(left, right);
  } catch (error: unknown) {
    logger.warn('[Web App Runtime State] operation failed', error);
    return false;
  }
}
