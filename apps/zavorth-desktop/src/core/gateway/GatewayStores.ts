import { atom } from 'nanostores';
import type {
  BotGroupSummary,
  BotSummary,
  ChatAttachment,
  ChatAttachmentKind,
} from '@zavorth/ui';
import type {
  AnnotateEvidenceSubmission,
  ConnectionState,
  ConversationSendWireParams,
  ConversationSendWireResult,
  GatewayEventMap,
  GroupRoutingPolicy,
  RoomAssignmentEventPayload,
  RoomHistoryResult,
  RoomMessageDeltaEventPayload,
  RoomMessageEventPayload,
  RoomRoutedEventPayload,
  RoomSendResult,
  SessionHistoryResult,
  SessionId,
  SessionSendResult,
  SessionSummary,
} from '@zavorth/gateway-client-core';
import {
  applyRemoteWidgetStateDelta,
  registerWidgetStateSyncDispatcher,
  upsertDesktopWidget,
  type WidgetJsonPatchOp,
} from '../prism/widgetsStore';
import { assembleStreamingSandboxedDocument } from '../prism/streamingStabilizer';
import { openFileInStudio } from '../studio/StudioStore';
import { parseSlideDeckDocument } from '../studio/slideDeckParser';
import { openRightPaneTab } from '../workspace/workspaceLayoutStorage';
import {
  prepareAnnotateSend,
} from '../workspace/annotateEvidence';
import type { DesktopWidgetSpec } from '../prism/contracts';
import { normalizeSessionLiveSteps } from '../session/liveStepsNormalizer';
import { applyGoalStatusText } from '../session/goals';
import {
  inferErrorSurface,
  userFacingErrorMessage,
} from '../failure/errorSurfaceInference.js';
import { notifyTurnCompleted } from '../notifications/NativeNotificationsBus';
import { ingestForgeToolResult } from '../plugins/ForgeChatProposalParser';

export type MessageCompletePayload = GatewayEventMap['message.complete'];
export type MessageInterimPayload = GatewayEventMap['message.interim'];
export type RequestCancelPayload = GatewayEventMap['request.cancel'];
export type SessionLiveInfo = GatewayEventMap['session.info'];
export type SessionTitlePayload = GatewayEventMap['session.title'];
export type SessionUsagePayload = GatewayEventMap['session.usage'];
export type StatusUpdatePayload = GatewayEventMap['status.update'];
export type SubagentEventPayload = GatewayEventMap['subagent.start'];
export type ToolCompletePayload = GatewayEventMap['tool.complete'];
export type ToolGeneratingPayload = GatewayEventMap['tool.generating'];
export type ToolStartPayload = GatewayEventMap['tool.start'];
export type ErrorPayload = GatewayEventMap['error'];
import type {
  BackgroundTask,
  MessageDeliveryStatus,
  SessionOwnerStamp,
  SubagentSession,
  ToolCallExecution,
  WorkspaceMessage,
} from '../session/types';
import {
  $activeSliceSessionId,
  createInitialSessionSlice,
  getSessionSlice,
  patchSessionSlice,
  publishSessionSlice,
} from '../session/sessionSliceStore';
import {
  appendThinkingDelta,
  finishReasoningTurn,
  recordGatewaySessionUsage,
  startReasoningTurn,
  updateReasoningPhase,
} from '../tokens/tokenomicsStore';
import {
  getWorkspaceGatewayPort,
  workspaceConnectionStatusStore,
  mapConnectionState,
  type WorkspaceConnectionStatus,
} from './IWorkspaceGatewayPort';
import { getRendererGatewayClient } from './RendererGatewayClient';
import {
  rejectServerRequest,
  resolveApprovalServerRequest,
  serverRequestsStore,
} from './serverRequestsStore';
import type { RoomRulePatch } from './roomRules';
import { gatewayStatusStore } from '../shell/LayoutBus';
import {
  resolveSessionOwner,
  sessionOwnersEqual,
  stampSessionOwner,
} from '../session/sessionOwnerStamp';

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function isNonEmptyRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(
    value &&
      typeof value === 'object' &&
      !Array.isArray(value) &&
      Object.keys(value as Record<string, unknown>).length > 0,
  );
}

function tryParseJsonRecord(value: unknown): Record<string, unknown> | null {
  if (isNonEmptyRecord(value)) return value;
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed.startsWith('{') || !trimmed.endsWith('}')) return null;
  try {
    const parsed: unknown = JSON.parse(trimmed);
    return isNonEmptyRecord(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

const PRISM_TOOL_NAMES = new Set([
  'prism_render',
  'create_widget',
  'render_widget',
  'living_surface',
  'zavorth_show_widget',
  'show_widget',
]);

function isPrismToolName(toolName: string | undefined): boolean {
  if (!toolName) return false;
  const normalized = toolName.trim().toLowerCase();
  if (PRISM_TOOL_NAMES.has(normalized)) return true;
  for (const candidate of PRISM_TOOL_NAMES) {
    if (normalized.endsWith(`__${candidate}`) || normalized.endsWith(`.${candidate}`)) {
      return true;
    }
  }
  return false;
}

const EXTENSION_MIME_MAP: Readonly<Record<string, { readonly kind: ChatAttachmentKind; readonly mimeType: string }>> = {
  '.png': { kind: 'image', mimeType: 'image/png' },
  '.jpg': { kind: 'image', mimeType: 'image/jpeg' },
  '.jpeg': { kind: 'image', mimeType: 'image/jpeg' },
  '.gif': { kind: 'image', mimeType: 'image/gif' },
  '.webp': { kind: 'image', mimeType: 'image/webp' },
  '.svg': { kind: 'image', mimeType: 'image/svg+xml' },
  '.avif': { kind: 'image', mimeType: 'image/avif' },
  '.bmp': { kind: 'image', mimeType: 'image/bmp' },
  '.ico': { kind: 'image', mimeType: 'image/x-icon' },
  '.mp3': { kind: 'audio', mimeType: 'audio/mpeg' },
  '.wav': { kind: 'audio', mimeType: 'audio/wav' },
  '.ogg': { kind: 'audio', mimeType: 'audio/ogg' },
  '.m4a': { kind: 'audio', mimeType: 'audio/mp4' },
  '.aac': { kind: 'audio', mimeType: 'audio/aac' },
  '.flac': { kind: 'audio', mimeType: 'audio/flac' },
  '.opus': { kind: 'audio', mimeType: 'audio/opus' },
  '.mp4': { kind: 'video', mimeType: 'video/mp4' },
  '.webm': { kind: 'video', mimeType: 'video/webm' },
  '.mov': { kind: 'video', mimeType: 'video/quicktime' },
  '.mkv': { kind: 'video', mimeType: 'video/x-matroska' },
  '.avi': { kind: 'video', mimeType: 'video/x-msvideo' },
  '.m4v': { kind: 'video', mimeType: 'video/x-m4v' },
  '.pdf': { kind: 'file', mimeType: 'application/pdf' },
  '.json': { kind: 'file', mimeType: 'application/json' },
  '.txt': { kind: 'file', mimeType: 'text/plain' },
  '.md': { kind: 'file', mimeType: 'text/markdown' },
  '.csv': { kind: 'file', mimeType: 'text/csv' },
  '.html': { kind: 'file', mimeType: 'text/html' },
};

function extractNameFromPathOrUrl(raw: string | undefined): string | null {
  if (!raw) return null;
  if (raw.startsWith('data:')) {
    const mimeMatch = /^data:([^;,]+)/i.exec(raw);
    const subtype = mimeMatch?.[1]?.split('/')[1] ?? 'bin';
    return `inline-media.${subtype}`;
  }
  const withoutQuery = raw.split(/[?#]/)[0] ?? raw;
  const lastSegment = withoutQuery.split(/[/\\]/).filter(Boolean).pop();
  return lastSegment && lastSegment.trim() ? lastSegment.trim() : null;
}

function inferAttachmentKindAndMime(input: {
  readonly kind?: unknown;
  readonly mimeType?: unknown;
  readonly name?: string;
  readonly url?: string;
  readonly dataUrl?: string;
  readonly filePath?: string;
}): { readonly kind: ChatAttachmentKind; readonly mimeType: string } {
  let mimeType =
    typeof input.mimeType === 'string' && input.mimeType.trim()
      ? input.mimeType.trim().toLowerCase()
      : '';

  const dataSource = input.dataUrl ?? (input.url?.startsWith('data:') ? input.url : undefined);
  if (!mimeType && dataSource) {
    const match = /^data:([^;,]+)/i.exec(dataSource);
    if (match?.[1]) {
      mimeType = match[1].trim().toLowerCase();
    }
  }

  const candidateName = (input.name || input.url || input.filePath || '').split(/[?#]/)[0] ?? '';
  const dotIdx = candidateName.lastIndexOf('.');
  const ext = dotIdx >= 0 ? candidateName.slice(dotIdx).toLowerCase() : '';
  const extInfo = ext ? EXTENSION_MIME_MAP[ext] : undefined;

  if (!mimeType && extInfo) {
    mimeType = extInfo.mimeType;
  }
  if (!mimeType) {
    mimeType = 'application/octet-stream';
  }

  const rawKind = input.kind;
  if (rawKind === 'image' || rawKind === 'audio' || rawKind === 'video') {
    return { kind: rawKind, mimeType };
  }
  if (mimeType.startsWith('image/')) return { kind: 'image', mimeType };
  if (mimeType.startsWith('audio/')) return { kind: 'audio', mimeType };
  if (mimeType.startsWith('video/')) return { kind: 'video', mimeType };
  if (extInfo) return { kind: extInfo.kind, mimeType };
  return { kind: 'file', mimeType };
}

/**
 * Normalizes incoming attachment arrays and media URL lists from gateway events
 * (`message.complete`, `session.snapshot`, `room.message`, `tool.complete`) into
 * canonical `ChatAttachment` objects.
 */
export function normalizeIncomingAttachments(
  rawAttachments?: unknown,
  rawMediaUrls?: unknown,
  fallbackIdPrefix = 'att',
): readonly ChatAttachment[] {
  const results: ChatAttachment[] = [];
  const seenKeys = new Set<string>();

  const pushUnique = (attachment: ChatAttachment): void => {
    const dedupeKey =
      attachment.url ||
      attachment.dataUrl ||
      attachment.filePath ||
      attachment.artifactId ||
      attachment.id;
    if (seenKeys.has(dedupeKey)) return;
    seenKeys.add(dedupeKey);
    results.push(attachment);
  };

  if (Array.isArray(rawAttachments)) {
    rawAttachments.forEach((entry, index) => {
      if (typeof entry === 'string' && entry.trim()) {
        const trimmedUrl = entry.trim();
        const isData = trimmedUrl.startsWith('data:');
        const name = extractNameFromPathOrUrl(trimmedUrl) ?? `attachment-${index + 1}`;
        const { kind, mimeType } = inferAttachmentKindAndMime({
          name,
          url: isData ? undefined : trimmedUrl,
          dataUrl: isData ? trimmedUrl : undefined,
        });
        pushUnique({
          id: `${fallbackIdPrefix}-att-${index}`,
          kind,
          name,
          mimeType,
          ...(isData ? { dataUrl: trimmedUrl } : { url: trimmedUrl }),
          origin: 'agent',
        });
        return;
      }

      if (!isNonEmptyRecord(entry)) return;
      const rawUrl =
        typeof entry.url === 'string' && entry.url.trim()
          ? entry.url.trim()
          : typeof entry.mediaUrl === 'string' && entry.mediaUrl.trim()
            ? entry.mediaUrl.trim()
            : undefined;
      const rawDataUrl =
        typeof entry.dataUrl === 'string' && entry.dataUrl.trim()
          ? entry.dataUrl.trim()
          : rawUrl?.startsWith('data:')
            ? rawUrl
            : undefined;
      const url = rawUrl && !rawUrl.startsWith('data:') ? rawUrl : undefined;
      const filePath =
        typeof entry.filePath === 'string' && entry.filePath.trim()
          ? entry.filePath.trim()
          : typeof entry.path === 'string' && entry.path.trim()
            ? entry.path.trim()
            : undefined;
      const artifactId =
        typeof entry.artifactId === 'string' && entry.artifactId.trim()
          ? entry.artifactId.trim()
          : undefined;
      const name =
        (typeof entry.name === 'string' && entry.name.trim()) ||
        (typeof entry.fileName === 'string' && entry.fileName.trim()) ||
        extractNameFromPathOrUrl(url ?? rawDataUrl ?? filePath) ||
        `attachment-${index + 1}`;
      const { kind, mimeType } = inferAttachmentKindAndMime({
        kind: entry.kind ?? entry.type,
        mimeType: entry.mimeType ?? entry.mime_type ?? entry.contentType,
        name,
        url,
        dataUrl: rawDataUrl,
        filePath,
      });
      const sizeBytes =
        typeof entry.sizeBytes === 'number'
          ? entry.sizeBytes
          : typeof entry.size === 'number'
            ? entry.size
            : undefined;
      const durationMs = typeof entry.durationMs === 'number' ? entry.durationMs : undefined;
      const width = typeof entry.width === 'number' ? entry.width : undefined;
      const height = typeof entry.height === 'number' ? entry.height : undefined;
      const previewText =
        typeof entry.previewText === 'string'
          ? entry.previewText
          : typeof entry.content === 'string'
            ? entry.content
            : undefined;
      const rawOrigin = entry.origin;
      const origin: ChatAttachment['origin'] =
        rawOrigin === 'upload' ||
        rawOrigin === 'paste' ||
        rawOrigin === 'agent' ||
        rawOrigin === 'artifact'
          ? rawOrigin
          : 'agent';
      const id =
        typeof entry.id === 'string' && entry.id.trim()
          ? entry.id.trim()
          : `${fallbackIdPrefix}-att-${index}`;

      pushUnique({
        id,
        kind,
        name,
        mimeType,
        ...(url ? { url } : {}),
        ...(rawDataUrl ? { dataUrl: rawDataUrl } : {}),
        ...(filePath ? { filePath } : {}),
        ...(artifactId ? { artifactId } : {}),
        ...(sizeBytes !== undefined ? { sizeBytes } : {}),
        ...(durationMs !== undefined ? { durationMs } : {}),
        ...(width !== undefined ? { width } : {}),
        ...(height !== undefined ? { height } : {}),
        ...(previewText !== undefined ? { previewText } : {}),
        origin,
      });
    });
  }

  if (Array.isArray(rawMediaUrls)) {
    rawMediaUrls.forEach((item, index) => {
      if (typeof item !== 'string' || !item.trim()) return;
      const trimmedUrl = item.trim();
      const isData = trimmedUrl.startsWith('data:');
      const name = extractNameFromPathOrUrl(trimmedUrl) ?? `media-${index + 1}`;
      const { kind, mimeType } = inferAttachmentKindAndMime({
        name,
        url: isData ? undefined : trimmedUrl,
        dataUrl: isData ? trimmedUrl : undefined,
      });
      pushUnique({
        id: `${fallbackIdPrefix}-media-${index}`,
        kind,
        name,
        mimeType,
        ...(isData ? { dataUrl: trimmedUrl } : { url: trimmedUrl }),
        origin: 'agent',
      });
    });
  }

  return results;
}

function extractPrismCandidateSpec(
  record: Record<string, unknown>,
  allowUnmarkedSpec: boolean,
): Record<string, unknown> | null {
  if (isNonEmptyRecord(record.__prismWidget)) {
    return record.__prismWidget;
  }
  if (isNonEmptyRecord(record.widgetSpec)) {
    return record.widgetSpec;
  }
  if (isNonEmptyRecord(record.widget)) {
    return record.widget;
  }
  const hasExplicitMarker = record.__prismWidget === true;
  const hasTemplateAndPayload =
    typeof record.template === 'string' &&
    record.template.trim().length > 0 &&
    (isNonEmptyRecord(record.report) ||
      isNonEmptyRecord(record.data) ||
      isNonEmptyRecord(record.state) ||
      (typeof record.widgetCode === 'string' && record.widgetCode.trim().length > 0));
  const hasWidgetCode =
    (typeof record.widgetCode === 'string' && record.widgetCode.trim().length > 0) ||
    (typeof record.widget_code === 'string' && record.widget_code.trim().length > 0);
  const hasPrismToolShape =
    allowUnmarkedSpec &&
    ((typeof record.template === 'string' && record.template.trim().length > 0) ||
      (typeof record.title === 'string' && record.title.trim().length > 0) ||
      isNonEmptyRecord(record.report) ||
      hasWidgetCode);

  if (hasExplicitMarker || hasTemplateAndPayload || hasWidgetCode || hasPrismToolShape) {
    return record;
  }
  return null;
}

function registerCandidateWidgetSpec(
  candidate: Record<string, unknown>,
  sessionId: string | undefined,
  fallbackId: string,
): string {
  const id =
    (typeof candidate.id === 'string' && candidate.id.trim()) ||
    (typeof candidate.widgetId === 'string' && candidate.widgetId.trim()) ||
    fallbackId;
  const title =
    (typeof candidate.title === 'string' && candidate.title.trim()) ||
    (typeof candidate.template === 'string' && candidate.template.trim()) ||
    id;
  const template =
    typeof candidate.template === 'string' && candidate.template.trim()
      ? candidate.template.trim()
      : undefined;
  const widgetCode =
    typeof candidate.widgetCode === 'string'
      ? candidate.widgetCode
      : typeof candidate.widget_code === 'string'
        ? candidate.widget_code
        : typeof candidate.code === 'string'
          ? candidate.code
          : typeof candidate.html === 'string'
            ? candidate.html
            : undefined;
  const report = isNonEmptyRecord(candidate.report)
    ? candidate.report
    : isNonEmptyRecord(candidate.data)
      ? candidate.data
      : undefined;
  const state = isNonEmptyRecord(candidate.state) ? candidate.state : undefined;
  const size = typeof candidate.size === 'string' ? candidate.size : 'inline';
  const pinned = typeof candidate.pinned === 'boolean' ? candidate.pinned : undefined;
  const resolvedSessionId =
    typeof candidate.sessionId === 'string' && candidate.sessionId.trim()
      ? candidate.sessionId.trim()
      : sessionId;

  const specInput: Partial<DesktopWidgetSpec> & { title: string } = {
    id,
    title,
    ...(template ? { template } : {}),
    ...(widgetCode !== undefined ? { widgetCode } : {}),
    ...(report ? { report } : {}),
    ...(state ? { state } : {}),
    size,
    ...(pinned !== undefined ? { pinned } : {}),
    ...(resolvedSessionId ? { sessionId: resolvedSessionId } : {}),
  };

  const registered = upsertDesktopWidget(specInput);

  if (
    (template?.toLowerCase() === 'slide-deck' || (report && Array.isArray(report.slides))) &&
    report
  ) {
    const serializedDeck = JSON.stringify({ title, ...report }, null, 2);
    if (parseSlideDeckDocument(serializedDeck)) {
      const slug =
        title
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '') || 'presentation';
      openFileInStudio(`${slug}.slides.json`, serializedDeck, 'json');
      openRightPaneTab('studio');
    }
  }

  return registered.id;
}

/**
 * Inspects message payloads, tool calls, and tool results for PrismUI widget
 * specifications (`prism_render`, `create_widget`, `render_widget`,
 * `living_surface`, `__prismWidget`, or `template` + `report`/`widgetCode`),
 * registers them in `$desktopWidgets`, and returns their widget IDs.
 */
export function extractAndRegisterPrismWidgets(options: {
  readonly sessionId?: string;
  readonly messageId?: string;
  readonly toolName?: string;
  readonly toolArgs?: unknown;
  readonly toolResult?: unknown;
  readonly widgetSpec?: unknown;
  readonly widgetSpecs?: unknown;
  readonly toolCalls?: unknown;
}): readonly string[] {
  const widgetIds: string[] = [];
  const seen = new Set<string>();
  const prefix = options.messageId || options.sessionId || 'prism';

  const addWidgetId = (id: string): void => {
    if (!id || seen.has(id)) return;
    seen.add(id);
    widgetIds.push(id);
  };

  const directSpec = tryParseJsonRecord(options.widgetSpec);
  if (directSpec) {
    const candidate = extractPrismCandidateSpec(directSpec, true) ?? directSpec;
    addWidgetId(registerCandidateWidgetSpec(candidate, options.sessionId, `widget-${prefix}-0`));
  }

  if (Array.isArray(options.widgetSpecs)) {
    options.widgetSpecs.forEach((rawSpec, index) => {
      const parsed = tryParseJsonRecord(rawSpec);
      if (!parsed) return;
      const candidate = extractPrismCandidateSpec(parsed, true) ?? parsed;
      addWidgetId(
        registerCandidateWidgetSpec(candidate, options.sessionId, `widget-${prefix}-${index}`),
      );
    });
  }

  const isPrismTool = isPrismToolName(options.toolName);
  const argsRecord = tryParseJsonRecord(options.toolArgs);
  const resultRecord = tryParseJsonRecord(options.toolResult);

  if (isPrismTool && (argsRecord || resultRecord)) {
    const merged: Record<string, unknown> = {
      ...(argsRecord ?? {}),
      ...(resultRecord ?? {}),
      ...(resultRecord && isNonEmptyRecord(resultRecord.__prismWidget)
        ? resultRecord.__prismWidget
        : {}),
      ...(resultRecord && isNonEmptyRecord(resultRecord.widgetSpec)
        ? resultRecord.widgetSpec
        : {}),
      ...(resultRecord && isNonEmptyRecord(resultRecord.widget) ? resultRecord.widget : {}),
    };
    const candidate = extractPrismCandidateSpec(merged, true);
    if (candidate) {
      addWidgetId(
        registerCandidateWidgetSpec(candidate, options.sessionId, `widget-${prefix}-tool`),
      );
    }
  } else {
    const fromResult = resultRecord ? extractPrismCandidateSpec(resultRecord, false) : null;
    if (fromResult) {
      addWidgetId(
        registerCandidateWidgetSpec(
          { ...(argsRecord ?? {}), ...fromResult },
          options.sessionId,
          `widget-${prefix}-result`,
        ),
      );
    } else {
      const fromArgs = argsRecord ? extractPrismCandidateSpec(argsRecord, false) : null;
      if (fromArgs) {
        addWidgetId(
          registerCandidateWidgetSpec(fromArgs, options.sessionId, `widget-${prefix}-args`),
        );
      }
    }
  }

  if (Array.isArray(options.toolCalls)) {
    options.toolCalls.forEach((rawCall, index) => {
      const callRecord = asRecord(rawCall);
      const callId =
        typeof callRecord.id === 'string' && callRecord.id.trim()
          ? callRecord.id.trim()
          : typeof callRecord.callId === 'string' && callRecord.callId.trim()
            ? callRecord.callId.trim()
            : `${prefix}-tc-${index}`;
      const callToolName =
        typeof callRecord.toolName === 'string'
          ? callRecord.toolName
          : typeof callRecord.name === 'string'
            ? callRecord.name
            : undefined;
      const nestedIds = extractAndRegisterPrismWidgets({
        sessionId: options.sessionId,
        messageId: callId,
        toolName: callToolName,
        toolArgs: callRecord.args ?? callRecord.arguments,
        toolResult: callRecord.result ?? callRecord.output,
        widgetSpec: callRecord.widgetSpec ?? callRecord.widget,
      });
      nestedIds.forEach(addWidgetId);
    });
  }

  return widgetIds;
}

const pendingTurnWidgetIds = new Map<string, readonly string[]>();
const pendingTurnAttachments = new Map<string, readonly ChatAttachment[]>();

function formatError(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

// ============================================================================
// Bots Store (Real Gateway Data)
// ============================================================================

export const botsStore = atom<readonly BotSummary[]>([]);
export const botsLoadingStore = atom<boolean>(false);
export const botsErrorStore = atom<string | null>(null);

export async function loadBotsFromGateway(): Promise<void> {
  botsLoadingStore.set(true);
  botsErrorStore.set(null);

  try {
    const bots = await getWorkspaceGatewayPort().listAgents();
    botsStore.set(bots);
  } catch (error) {
    botsErrorStore.set(formatError(error, 'Failed to load bots'));
    rendererLogger.error('[GatewayStores] Failed to load bots:', error);
  } finally {
    botsLoadingStore.set(false);
  }
}

// ============================================================================
// Sessions Store (Real Gateway Data)
// ============================================================================

/**
 * A gateway summary plus the owner captured before the list was requested. The
 * wire protocol deliberately says nothing about Desktop-local connection ids;
 * the tag is renderer bookkeeping and never leaves this process boundary.
 */
export type OwnedSessionSummary = SessionSummary & {
  readonly owner?: SessionOwnerStamp;
};

export const gatewaySessionsStore = atom<readonly OwnedSessionSummary[]>([]);
export const gatewaySessionsLoadingStore = atom<boolean>(false);
export const gatewaySessionsErrorStore = atom<string | null>(null);

/** Monotonic list sequence so a stale page never repopulates a newer home. */
let sessionsLoadSequence = 0;

export async function loadSessionsFromGateway(): Promise<void> {
  const sequence = ++sessionsLoadSequence;
  gatewaySessionsLoadingStore.set(true);
  gatewaySessionsErrorStore.set(null);

  // Capture the serving owner BEFORE the request. A profile/connection switch
  // that lands while the list is in flight must not re-stamp the response as
  // the new home — the rows belong to whichever gateway actually served them.
  const requestedOwner = resolveSessionOwner(gatewayStatusStore.get()) ?? undefined;

  try {
    const sessions = await getWorkspaceGatewayPort().listSessions();
    if (sequence !== sessionsLoadSequence) return;

    const activeOwner = resolveSessionOwner(gatewayStatusStore.get()) ?? undefined;
    if (!sessionOwnersEqual(requestedOwner, activeOwner)) {
      // The home changed mid-flight; this page is foreign to the current one.
      // The switch itself reloads the list under the new owner.
      return;
    }

    gatewaySessionsStore.set(
      sessions.map((session) => stampSessionOwner(session, requestedOwner)),
    );
  } catch (error) {
    if (sequence !== sessionsLoadSequence) return;
    gatewaySessionsErrorStore.set(formatError(error, 'Failed to load sessions'));
    rendererLogger.error('[GatewayStores] Failed to load sessions:', error);
  } finally {
    if (sequence === sessionsLoadSequence) gatewaySessionsLoadingStore.set(false);
  }
}

export async function createGatewaySession(title: string): Promise<string> {
  return getWorkspaceGatewayPort().createSession({ title, kind: 'chat' });
}

/**
 * The single funnel every session send crosses (`sendChatMessage`,
 * `dispatchPromptToSession`, retry, bot delivery). Pending annotation evidence
 * is consumed here so no caller can forget it and none can double-prepend:
 * the packed comment block becomes the head of this turn, the boundary receipt
 * rides the same wire call, and the queue clears only after the gateway
 * accepts. A failed send leaves the evidence pending for the retry.
 */
export async function sendMessageToGateway(
  sessionId: string,
  content: string,
  attachments?: readonly ChatAttachment[],
  options?: {
    readonly webSearchEnabled?: boolean;
    /** Explicit evidence (already consumed elsewhere); bypasses the pending queue. */
    readonly annotateEvidence?: AnnotateEvidenceSubmission;
  },
): Promise<SessionSendResult> {
  const envelope = options?.annotateEvidence
    ? { content, evidence: options.annotateEvidence, commit: () => undefined }
    : prepareAnnotateSend(sessionId, content);

  const wireOptions =
    envelope.evidence || options?.webSearchEnabled !== undefined
      ? {
          ...(options?.webSearchEnabled !== undefined
            ? { webSearchEnabled: options.webSearchEnabled }
            : {}),
          ...(envelope.evidence ? { annotateEvidence: envelope.evidence } : {}),
        }
      : undefined;

  const result = await getWorkspaceGatewayPort().sendSessionMessage(
    sessionId,
    envelope.content,
    attachments,
    wireOptions,
  );
  envelope.commit();
  return result;
}

export async function getSessionHistoryFromGateway(
  sessionId: string,
  limit?: number,
  beforeRowId?: string,
  afterRowId?: string,
): Promise<SessionHistoryResult> {
  return getWorkspaceGatewayPort().getSessionHistory(sessionId, {
    limit,
    beforeRowId,
    afterRowId,
  });
}

// ============================================================================
// Chat & Room Stores (Unified Transcript & Telemetry State)
// ============================================================================

/**
 * Failure-carrying shapes read by `TurnFailureCard` consumers
 * (`msg.error` / `msg.errorSurface` in ChatStreamView). Neither
 * `WorkspaceMessage` nor `ChatMessage` declares these fields yet, so
 * failure sinks attach them structurally.
 */
type WorkspaceMessageWithError = WorkspaceMessage & {
  readonly error?: string;
  readonly errorSurface?: ReturnType<typeof inferErrorSurface>;
};

type ChatMessageWithError = ChatMessage & {
  readonly error?: string;
  readonly errorSurface?: ReturnType<typeof inferErrorSurface>;
};

export interface ChatMessage {
  readonly id: string;
  readonly role: 'user' | 'assistant' | 'system' | 'tool';
  readonly content: string;
  readonly timestamp: number;
  readonly deliveryStatus?: MessageDeliveryStatus;
  readonly retryPrompt?: string;
  readonly author?: string;
  readonly toolCalls?: readonly ToolCallExecution[];
  readonly thoughts?: string;
  readonly interim?: boolean;
  readonly attachments?: readonly ChatAttachment[];
  readonly widgetIds?: readonly string[];
}

import type { StatusStackGroup, StatusStackItem } from '@zavorth/core';
import {
  activeGroupIdStore,
  activeGroupMembersStore,
  chatSessionIdStore,
} from '../conversation/ConversationStore.js';
import { applyIncomingAgentReaction } from '../conversation/reactions.js';
import {
  $todosBySession,
  clearAllSessionTodos,
  clearActiveSessionTodos,
  hydrateTodosFromStorage,
  setSessionTodos,
} from '../session/todosStore.js';
import { formatTodoProgress, nextTodosFromEvent, todoTree, type TodoItem } from '../session/todos.js';
import {
  compactionNoticeStore,
  statusStackGroupsStore,
  updateStatusStackGroup,
} from '../shell/LayoutBus.js';
import { rendererLogger } from '../logging/rendererLogger.js';
export { activeGroupIdStore, activeGroupMembersStore, chatSessionIdStore };

let activeChatHandlersCleanup: (() => void) | null = null;
const activeTaskStatusItems = new Map<string, StatusStackItem>();
const activeSubagentStatusItems = new Map<string, StatusStackItem>();

const TODO_ITEM_STATUS: Readonly<
  Record<TodoItem['status'], NonNullable<StatusStackItem['status']>>
> = {
  pending: 'pending',
  in_progress: 'running',
  completed: 'done',
  cancelled: 'cancelled',
};

function todosToStatusGroup(todos: readonly TodoItem[]): StatusStackGroup | null {
  if (todos.length === 0) return null;
  const summary = formatTodoProgress(todos);
  return {
    kind: 'todos',
    title: 'Todos',
    ...(summary ? { summary } : {}),
    items: todoTree(todos).map(({ item, depth }) => ({
      id: item.id,
      label: item.content,
      status: TODO_ITEM_STATUS[item.status],
      ...(depth > 0 ? { depth } : {}),
    })),
  };
}

/** Publish the active session's plan into the composer status stack. */
function syncTodoStatusStack(): void {
  const sessionId = chatSessionIdStore.get();
  const todos = sessionId ? ($todosBySession.get()[sessionId] ?? []) : [];
  updateStatusStackGroup(todosToStatusGroup(todos) ?? { kind: 'todos', title: 'Todos', items: [] });
}

const pendingSessionSubscriptions = new Map<string, Promise<void>>();
const subscribedSessionIds = new Set<string>();
let subscriptionEpoch = 0;

function subscribeSessionOnClient(
  client: NonNullable<ReturnType<typeof getRendererGatewayClient>>,
  sessionId: string,
): Promise<void> {
  if (typeof client.subscribeSession !== 'function') return Promise.resolve();
  const existing = pendingSessionSubscriptions.get(sessionId);
  if (existing) return existing;
  const epoch = subscriptionEpoch;
  const subscription = client
    .subscribeSession({ sessionId: sessionId as SessionId, replayMode: 'full' })
    .then(() => {
      if (epoch === subscriptionEpoch) subscribedSessionIds.add(sessionId);
    })
    .catch((error: unknown) => {
      if (epoch === subscriptionEpoch) subscribedSessionIds.delete(sessionId);
      rendererLogger.warn(
        `[GatewayStores] Failed to subscribe session (sessionId=${sessionId}); continuing without live subscription:`,
        error,
      );
    })
    .finally(() => {
      if (pendingSessionSubscriptions.get(sessionId) === subscription) {
        pendingSessionSubscriptions.delete(sessionId);
      }
    });
  pendingSessionSubscriptions.set(sessionId, subscription);
  return subscription;
}

export async function ensureChatSessionSubscription(sessionId: string): Promise<void> {
  const client = getRendererGatewayClient();
  if (!client || client.state !== 'connected') {
    rendererLogger.warn(
      `[GatewayStores] ensureChatSessionSubscription skipped: gateway not connected (sessionId=${sessionId}, state=${client?.state ?? 'no-client'})`,
    );
    return;
  }
  await subscribeSessionOnClient(client, sessionId);
}

export const chatMessagesStore = atom<readonly ChatMessage[]>([]);
export const chatStreamingStore = atom<boolean>(false);

export interface SessionUsageTelemetrySnapshot {
  readonly inputTokens?: number;
  readonly outputTokens?: number;
  readonly totalTokens: number;
  readonly estimatedCostUsd?: number | null;
  readonly cacheHitRate?: number | null;
  readonly tokensPerSecond?: number | null;
}

export const sessionUsageTelemetryStore = atom<SessionUsageTelemetrySnapshot | null>(null);

export interface RoomMessage {
  readonly id: string;
  readonly turnId: string;
  readonly role: 'user' | 'assistant';
  readonly content: string;
  readonly timestamp: number;
  readonly author: string | null;
  readonly attachments?: readonly ChatAttachment[];
  readonly widgetIds?: readonly string[];
}

export interface RoomRoutingState {
  readonly groupId: string;
  readonly turnId: string;
  readonly policy: GroupRoutingPolicy;
  readonly reason: string;
  readonly recipients: readonly string[];
  readonly at: string;
  readonly assignments: readonly RoomAssignmentState[];
}

export interface RoomAssignmentState {
  readonly sessionId: string;
  readonly ok: boolean;
  readonly error?: string;
}

export interface RoomPartial {
  readonly turnId: string;
  readonly sessionId: string;
  readonly text: string;
}

export type RoomHistoryState = 'idle' | 'loading' | 'loaded' | 'error';

export const roomMessagesStore = atom<readonly RoomMessage[]>([]);
export const roomRoutingStore = atom<readonly RoomRoutingState[]>([]);
export const roomPartialsStore = atom<readonly RoomPartial[]>([]);
export const roomHistoryStateStore = atom<RoomHistoryState>('idle');
export const roomHistoryHasMoreStore = atom<boolean>(false);

export const sessionStatusUpdatesStore = atom<Readonly<Record<string, StatusUpdatePayload>>>({});
export const sessionSubagentsStore = atom<Readonly<Record<string, readonly SubagentSession[]>>>({});
export const sessionTasksStore = atom<Readonly<Record<string, readonly BackgroundTask[]>>>({});

export function closeRoomChatSession(): void {
  activeGroupIdStore.set(null);
  activeGroupMembersStore.set(null);
  roomMessagesStore.set([]);
  roomRoutingStore.set([]);
  roomPartialsStore.set([]);
  roomHistoryStateStore.set('idle');
  roomHistoryHasMoreStore.set(false);
}

export function openGroupChatSession(groupId: string, memberIds: readonly string[]): void {
  $activeSliceSessionId.set(groupId);
  activeGroupMembersStore.set([...memberIds]);
  activeGroupIdStore.set(groupId);
  activeTaskStatusItems.clear();
  activeSubagentStatusItems.clear();
  sessionUsageTelemetryStore.set(null);
  statusStackGroupsStore.set([]);
  compactionNoticeStore.set({ active: false, tokensSummarized: 0 });
  chatMessagesStore.set([]);
  chatStreamingStore.set(false);
  roomMessagesStore.set([]);
  roomRoutingStore.set([]);
  roomPartialsStore.set([]);
  roomHistoryStateStore.set('loading');
  roomHistoryHasMoreStore.set(false);
  void loadRoomHistory(groupId);
}

function isRoomHistoryResult(value: RoomHistoryResult | void): value is RoomHistoryResult {
  return Boolean(value && typeof value === 'object' && Array.isArray(value.entries));
}

export async function loadRoomHistory(groupId: string): Promise<void> {
  roomHistoryStateStore.set('loading');
  try {
    const page = await getWorkspaceGatewayPort().loadRoomHistory(groupId);
    if (!isRoomHistoryResult(page)) {
      roomHistoryStateStore.set('loaded');
      return;
    }
    const current = roomMessagesStore.get();
    const known = new Set(current.map((item) => item.id));
    const fromHistory = page.entries
      .filter((entry) => !known.has(entry.id))
      .map((entry): RoomMessage => {
        const raw = asRecord(entry);
        const attachments = normalizeIncomingAttachments(
          entry.attachments ?? raw.attachments,
          entry.mediaUrls ?? raw.mediaUrls ?? raw.media_urls,
          entry.id,
        );
        const widgetIds = extractAndRegisterPrismWidgets({
          sessionId: entry.sessionId ?? groupId,
          messageId: entry.id,
          widgetSpec: entry.widgetSpec ?? raw.widgetSpec ?? raw.widget,
          widgetSpecs: entry.widgetSpecs ?? raw.widgetSpecs ?? raw.widgets,
          toolCalls: raw.toolCalls ?? raw.tool_calls,
        });
        return {
          id: entry.id,
          turnId: entry.turnId,
          role: entry.role,
          content: entry.content,
          timestamp: Date.parse(entry.at) || Date.now(),
          author: entry.sessionId,
          ...(attachments.length > 0 ? { attachments } : {}),
          ...(widgetIds.length > 0 ? { widgetIds } : {}),
        };
      });
    roomMessagesStore.set(
      [...current, ...fromHistory].sort((left, right) => left.timestamp - right.timestamp),
    );
    roomHistoryStateStore.set('loaded');
    roomHistoryHasMoreStore.set(Boolean(page.hasMore));
  } catch (error) {
    roomHistoryStateStore.set('error');
    rendererLogger.error('[GatewayStores] Failed to load the room history:', error);
  }
}

function appendMessage(message: ChatMessage): void {
  chatMessagesStore.set([...chatMessagesStore.get(), message]);
}

function upsertMessage(message: ChatMessage): void {
  const current = chatMessagesStore.get();
  const index = current.findIndex((item) => item.id === message.id);
  if (index === -1) {
    chatMessagesStore.set([...current, message]);
    return;
  }
  chatMessagesStore.set([...current.slice(0, index), message, ...current.slice(index + 1)]);
}

function removeMessageById(id: string): void {
  const current = chatMessagesStore.get();
  if (!current.some((item) => item.id === id)) return;
  chatMessagesStore.set(current.filter((item) => item.id !== id));
}

function toWorkspaceMessage(message: ChatMessage): WorkspaceMessage {
  return {
    id: message.id,
    role: message.role,
    content: message.content,
    timestamp: message.timestamp,
    ...(message.thoughts ? { thoughts: message.thoughts } : {}),
    ...(message.attachments && message.attachments.length > 0
      ? { attachments: message.attachments }
      : {}),
    ...(message.widgetIds && message.widgetIds.length > 0
      ? { widgetIds: message.widgetIds }
      : {}),
  };
}

function ensureSessionSlice(sessionId: string) {
  const existing = getSessionSlice(sessionId);
  if (existing) return existing;
  const created = createInitialSessionSlice(sessionId);
  publishSessionSlice(sessionId, created);
  return created;
}

function upsertSliceMessage(sessionId: string, message: WorkspaceMessage): void {
  const slice = ensureSessionSlice(sessionId);
  const existingIdx = slice.messages.findIndex((item) => item.id === message.id);
  const nextMessages =
    existingIdx === -1
      ? [...slice.messages, message]
      : [
          ...slice.messages.slice(0, existingIdx),
          message,
          ...slice.messages.slice(existingIdx + 1),
        ];
  patchSessionSlice(sessionId, { messages: nextMessages });
}

function removeSliceMessageById(sessionId: string, id: string): void {
  const slice = getSessionSlice(sessionId);
  if (!slice || !slice.messages.some((item) => item.id === id)) return;
  patchSessionSlice(sessionId, {
    messages: slice.messages.filter((item) => item.id !== id),
  });
}

function subscribeRoomEvents(
  client: NonNullable<ReturnType<typeof getRendererGatewayClient>>,
): (() => void)[] {
  return [
    client.on('room.routed', (payload) => {
      const event = payload as RoomRoutedEventPayload;
      if (event.groupId !== activeGroupIdStore.get()) return;
      const current = roomRoutingStore.get();
      if (current.some((item) => item.turnId === event.turnId)) return;
      roomRoutingStore.set([
        ...current,
        {
          groupId: event.groupId,
          turnId: event.turnId,
          policy: event.policy,
          reason: event.reason,
          recipients: [...event.recipients],
          at: event.at,
          assignments: [],
        },
      ]);
    }),

    client.on('room.assignment', (payload) => {
      const event = payload as RoomAssignmentEventPayload;
      const current = roomRoutingStore.get();
      const index = current.findIndex((item) => item.turnId === event.turnId);
      const existingTurn = current[index];
      if (!existingTurn || existingTurn.groupId !== event.groupId) return;
      const assignment: RoomAssignmentState = {
        sessionId: event.sessionId,
        ok: event.ok,
        ...(event.error === undefined ? {} : { error: event.error }),
      };
      roomRoutingStore.set([
        ...current.slice(0, index),
        {
          ...existingTurn,
          assignments: [
            ...existingTurn.assignments.filter((item) => item.sessionId !== event.sessionId),
            assignment,
          ],
        },
        ...current.slice(index + 1),
      ]);
    }),

    client.on('room.message', (payload) => {
      const event = payload as RoomMessageEventPayload;
      if (event.groupId !== activeGroupIdStore.get()) return;
      const raw = asRecord(payload);
      const attachments = normalizeIncomingAttachments(
        event.attachments ?? raw.attachments,
        event.mediaUrls ?? raw.mediaUrls ?? raw.media_urls,
        event.messageId,
      );
      const widgetIds = extractAndRegisterPrismWidgets({
        sessionId: event.sessionId ?? event.groupId,
        messageId: event.messageId,
        widgetSpec: event.widgetSpec ?? raw.widgetSpec ?? raw.widget,
        widgetSpecs: event.widgetSpecs ?? raw.widgetSpecs ?? raw.widgets,
        toolCalls: raw.toolCalls ?? raw.tool_calls,
      });
      const current = roomMessagesStore.get();
      if (!current.some((item) => item.id === event.messageId)) {
        roomMessagesStore.set([
          ...current,
          {
            id: event.messageId,
            turnId: event.turnId,
            role: event.role,
            content: event.content,
            timestamp: Date.parse(event.at) || Date.now(),
            author: event.sessionId,
            ...(attachments.length > 0 ? { attachments } : {}),
            ...(widgetIds.length > 0 ? { widgetIds } : {}),
          },
        ]);
      }
      if (event.sessionId) {
        roomPartialsStore.set(
          roomPartialsStore.get().filter(
            (partial) =>
              !(partial.turnId === event.turnId && partial.sessionId === event.sessionId),
          ),
        );
      }
    }),

    client.on('room.message.delta', (payload) => {
      const event = payload as RoomMessageDeltaEventPayload;
      if (event.groupId !== activeGroupIdStore.get()) return;
      const delta = String(event.delta ?? '');
      if (!delta) return;
      const current = roomPartialsStore.get();
      const index = current.findIndex(
        (partial) => partial.turnId === event.turnId && partial.sessionId === event.sessionId,
      );
      const previous = index >= 0 ? (current[index]?.text ?? '') : '';
      const partial: RoomPartial = {
        turnId: event.turnId,
        sessionId: event.sessionId,
        text: event.accumulated || previous + delta,
      };
      roomPartialsStore.set(
        index >= 0
          ? [...current.slice(0, index), partial, ...current.slice(index + 1)]
          : [...current, partial],
      );
    }),
  ];
}

function markLatestUserMessageDeliveryStatus(
  sessionId: string,
  status: MessageDeliveryStatus,
  updateChatStore: boolean,
): void {
  const slice = getSessionSlice(sessionId);
  if (slice) {
    let targetIndex = -1;
    for (let i = slice.messages.length - 1; i >= 0; i -= 1) {
      if (slice.messages[i]?.role === 'user') {
        targetIndex = i;
        break;
      }
    }
    if (targetIndex >= 0 && slice.messages[targetIndex]?.deliveryStatus !== status) {
      const nextMessages = slice.messages.map((msg, idx) =>
        idx === targetIndex ? { ...msg, deliveryStatus: status } : msg,
      );
      patchSessionSlice(sessionId, { messages: nextMessages });
    }
  }

  if (updateChatStore) {
    const chatMessages = chatMessagesStore.get();
    let targetIndex = -1;
    for (let i = chatMessages.length - 1; i >= 0; i -= 1) {
      if (chatMessages[i]?.role === 'user') {
        targetIndex = i;
        break;
      }
    }
    if (targetIndex >= 0 && chatMessages[targetIndex]?.deliveryStatus !== status) {
      chatMessagesStore.set(
        chatMessages.map((msg, idx) =>
          idx === targetIndex ? { ...msg, deliveryStatus: status } : msg,
        ),
      );
    }
  }
}

function subscribeMessageAndReasoningEvents(
  client: NonNullable<ReturnType<typeof getRendererGatewayClient>>,
  isRelevantSession: (sessionId: string) => boolean,
): (() => void)[] {
  const handleReasoningChunk = (payload: unknown): void => {
    const event = payload as { readonly sessionId: string; readonly text: string };
    if (!event?.sessionId) return;
    const slice = ensureSessionSlice(event.sessionId);
    const nextThinking = slice.thinking + (event.text ?? '');
    patchSessionSlice(event.sessionId, {
      thinking: nextThinking,
      busy: true,
    });
    if (event.sessionId === chatSessionIdStore.get()) {
      updateReasoningPhase('analyzing');
      appendThinkingDelta(event.text ?? '');
      const deltaId = `delta-${event.sessionId}`;
      const existing = chatMessagesStore.get().find((item) => item.id === deltaId);
      if (existing) {
        upsertMessage({ ...existing, thoughts: nextThinking });
      }
    }
  };

  return [
    client.on('message.start', (payload) => {
      const event = asRecord(payload);
      const sessionId = typeof event.sessionId === 'string' ? event.sessionId : chatSessionIdStore.get();
      if (!sessionId) return;
      pendingTurnWidgetIds.delete(sessionId);
      pendingTurnAttachments.delete(sessionId);
      ensureSessionSlice(sessionId);
      markLatestUserMessageDeliveryStatus(sessionId, 'read', isRelevantSession(sessionId));
      patchSessionSlice(sessionId, {
        busy: true,
        awaitingResponse: true,
        thinking: '',
        turnStartedAt: Date.now(),
      });
      if (sessionId === chatSessionIdStore.get()) {
        chatStreamingStore.set(true);
        startReasoningTurn(`turn-${Date.now()}`, sessionId);
      }
    }),

    client.on('message.interim', (payload) => {
      const event = payload as MessageInterimPayload;
      if (!event?.sessionId) return;
      const interimId = `interim-${event.sessionId}`;
      const interimMsg: WorkspaceMessage = {
        id: interimId,
        role: 'assistant',
        content: event.text,
        timestamp: Date.now(),
      };
      upsertSliceMessage(event.sessionId, interimMsg);
      if (isRelevantSession(event.sessionId)) {
        upsertMessage({
          id: interimId,
          role: 'assistant',
          content: event.text,
          timestamp: interimMsg.timestamp,
          author: event.sessionId,
          interim: true,
        });
      }
    }),

    client.on('message.delta', (payload) => {
      const event = payload as { readonly text: string; readonly sessionId: string; readonly rowId?: string };
      if (!event?.sessionId) return;
      markLatestUserMessageDeliveryStatus(event.sessionId, 'read', isRelevantSession(event.sessionId));
      const rowId = event.rowId ?? `delta-${event.sessionId}`;
      const slice = ensureSessionSlice(event.sessionId);
      const existingSliceMsg = slice.messages.find((item) => item.id === rowId);
      const updatedText = (existingSliceMsg?.content ?? '') + (event.text ?? '');
      upsertSliceMessage(event.sessionId, {
        id: rowId,
        role: 'assistant',
        content: updatedText,
        timestamp: existingSliceMsg?.timestamp ?? Date.now(),
      });
      patchSessionSlice(event.sessionId, { busy: true, awaitingResponse: false });

      if (!isRelevantSession(event.sessionId)) return;
      updateReasoningPhase('synthesizing');
      const existingChatMsg = chatMessagesStore.get().find((item) => item.id === rowId);
      if (existingChatMsg) {
        upsertMessage({ ...existingChatMsg, content: existingChatMsg.content + event.text });
        return;
      }
      appendMessage({
        id: rowId,
        role: 'assistant',
        content: event.text,
        timestamp: Date.now(),
        author: event.sessionId,
      });
    }),

    client.on('message.complete', (payload) => {
      const event = payload as MessageCompletePayload;
      if (!event?.sessionId) return;
      const raw = asRecord(payload);
      const role = event.role ?? 'assistant';
      const deltaId = `delta-${event.sessionId}`;
      const interimId = `interim-${event.sessionId}`;

      // `outcome` is the reliable failure marker on MessageCompletePayload
      // ('success' | 'error' | 'interrupted' | 'stopped'); raw.error/failed
      // cover producers that only flag the payload loosely.
      const outcome =
        event.outcome ?? (typeof raw.outcome === 'string' ? raw.outcome : undefined);
      const rawErrorText =
        typeof raw.error === 'string' && raw.error.trim() ? raw.error : undefined;
      const isFailedComplete =
        role === 'assistant' &&
        (outcome === 'error' || rawErrorText !== undefined || raw.failed === true);
      const failureSurface = isFailedComplete
        ? {
            ...inferErrorSurface({
              errorText: rawErrorText ?? event.text,
              rawSurface: raw.errorSurface ?? raw.error_surface ?? raw.error,
            }),
            // Strip raw text so the failure card uses clean catalog copy.
            message: undefined,
          }
        : undefined;
      const completeContent = failureSurface
        ? userFacingErrorMessage(failureSurface)
        : event.text;

      if (role === 'assistant') {
        if (event.rowId !== deltaId) removeSliceMessageById(event.sessionId, deltaId);
        removeSliceMessageById(event.sessionId, interimId);
        markLatestUserMessageDeliveryStatus(
          event.sessionId,
          isFailedComplete ? 'failed' : 'read',
          isRelevantSession(event.sessionId),
        );
        // An unfinished plan at turn end is stale — the turn stopped without a
        // final todo update. A finished list lingers on its own.
        clearActiveSessionTodos(event.sessionId);
      }

      const directAttachments = normalizeIncomingAttachments(
        event.attachments ?? raw.attachments,
        event.mediaUrls ?? raw.mediaUrls ?? raw.media_urls,
        event.rowId,
      );
      const pendingAttachments =
        role === 'assistant' ? (pendingTurnAttachments.get(event.sessionId) ?? []) : [];
      if (role === 'assistant') {
        pendingTurnAttachments.delete(event.sessionId);
      }
      const mergedAttachments = normalizeIncomingAttachments(
        [...pendingAttachments, ...directAttachments],
        undefined,
        event.rowId,
      );

      const directWidgetIds = extractAndRegisterPrismWidgets({
        sessionId: event.sessionId,
        messageId: event.rowId,
        widgetSpec: event.widgetSpec ?? raw.widgetSpec ?? raw.widget,
        widgetSpecs: event.widgetSpecs ?? raw.widgetSpecs ?? raw.widgets,
        toolCalls: raw.toolCalls ?? raw.tool_calls,
      });
      const pendingWidgets =
        role === 'assistant' ? (pendingTurnWidgetIds.get(event.sessionId) ?? []) : [];
      if (role === 'assistant') {
        pendingTurnWidgetIds.delete(event.sessionId);
      }
      const mergedWidgetIds = Array.from(new Set([...pendingWidgets, ...directWidgetIds]));

      const slice = ensureSessionSlice(event.sessionId);
      const rawToolCalls = Array.isArray(raw.toolCalls)
        ? raw.toolCalls
        : Array.isArray(raw.tool_calls)
          ? raw.tool_calls
          : [];
      const fallbackToolCalls: readonly ToolCallExecution[] = rawToolCalls
        .map((entry, idx): ToolCallExecution | null => {
          const rec = asRecord(entry);
          const toolName =
            typeof rec.toolName === 'string'
              ? rec.toolName
              : typeof rec.name === 'string'
                ? rec.name
                : '';
          if (!toolName) return null;
          const id =
            typeof rec.id === 'string' && rec.id.trim().length > 0
              ? rec.id
              : `${event.rowId}-tc-${idx}`;
          const args = isNonEmptyRecord(rec.args) ? rec.args : {};
          const status: ToolCallExecution['status'] =
            rec.status === 'error'
              ? 'error'
              : rec.status === 'running'
                ? 'running'
                : 'success';
          const result =
            typeof rec.result === 'string'
              ? rec.result
              : typeof rec.summary === 'string'
                ? rec.summary
                : undefined;
          return { id, toolName, args, status, ...(result !== undefined ? { result } : {}) };
        })
        .filter((item): item is ToolCallExecution => item !== null);
      const completedToolCalls: readonly ToolCallExecution[] | undefined =
        role === 'assistant'
          ? slice.toolCalls.length > 0
            ? slice.toolCalls.map((tool) =>
                tool.status === 'running' ? { ...tool, status: 'success' as const } : tool,
              )
            : fallbackToolCalls.length > 0
              ? fallbackToolCalls
              : undefined
          : undefined;
      const rawRecalled = Array.isArray(raw.recalledMemories)
        ? raw.recalledMemories
        : Array.isArray(raw.memories)
          ? raw.memories
          : [];
      const recalledMemories = rawRecalled
        .map((entry, idx) => {
          if (!isNonEmptyRecord(entry)) return null;
          const summary =
            typeof entry.summary === 'string'
              ? entry.summary.trim()
              : typeof entry.content === 'string'
                ? entry.content.trim()
                : '';
          if (!summary) return null;
          return {
            id:
              typeof entry.id === 'string' && entry.id.trim().length > 0
                ? entry.id.trim()
                : `${event.rowId}-mem-${idx}`,
            summary,
            source: typeof entry.source === 'string' ? entry.source : undefined,
            score: typeof entry.score === 'number' ? entry.score : undefined,
          };
        })
        .filter((item): item is NonNullable<typeof item> => item !== null);
      const finalMsg: WorkspaceMessageWithError = {
        id: event.rowId,
        role,
        content: completeContent,
        timestamp: Date.now(),
        ...(slice.thinking ? { thoughts: slice.thinking } : {}),
        ...(completedToolCalls ? { toolCalls: completedToolCalls } : {}),
        ...(recalledMemories.length > 0 ? { recalledMemories } : {}),
        ...(role === 'assistant' && slice.liveSteps ? { liveSteps: slice.liveSteps } : {}),
        ...(mergedAttachments.length > 0 ? { attachments: mergedAttachments } : {}),
        ...(mergedWidgetIds.length > 0 ? { widgetIds: mergedWidgetIds } : {}),
        ...(failureSurface
          ? {
              deliveryStatus: 'failed' as const,
              error: rawErrorText ?? event.text,
              errorSurface: failureSurface,
            }
          : {}),
      };
      upsertSliceMessage(event.sessionId, finalMsg);
      patchSessionSlice(event.sessionId, {
        busy: role === 'assistant' ? false : slice.busy,
        awaitingResponse: role === 'assistant' ? false : slice.awaitingResponse,
        ...(role === 'assistant' ? { toolCalls: [] } : {}),
        ...(event.usage ? { usage: event.usage } : {}),
      });

      if (event.usage) {
        recordGatewaySessionUsage({
          sessionId: event.sessionId,
          model: slice.model || 'default',
          inputTokens: event.usage.inputTokens,
          outputTokens: event.usage.outputTokens,
          totalTokens: event.usage.totalTokens,
          estimatedCostUsd: event.usage.estimatedCostUsd,
        });
      } else if (role === 'assistant' && event.sessionId === chatSessionIdStore.get()) {
        finishReasoningTurn();
      }

      void notifyTurnCompleted(event, chatSessionIdStore.get() ?? '');

      if (!isRelevantSession(event.sessionId)) {
        if (role === 'assistant') {
          void import('../session/sessionUnreadStore').then((m) => {
            m.markSessionUnreadFinished(event.sessionId);
          });
        }
        return;
      }
      if (role === 'assistant') {
        if (event.rowId !== deltaId) removeMessageById(deltaId);
        removeMessageById(interimId);
        chatStreamingStore.set(false);
      }
      const chatMsg: ChatMessageWithError = {
        id: event.rowId,
        role,
        content: completeContent,
        timestamp: finalMsg.timestamp,
        author: event.sessionId,
        toolCalls: completedToolCalls,
        thoughts: slice.thinking || undefined,
        ...(mergedAttachments.length > 0 ? { attachments: mergedAttachments } : {}),
        ...(mergedWidgetIds.length > 0 ? { widgetIds: mergedWidgetIds } : {}),
        ...(failureSurface
          ? {
              deliveryStatus: 'failed' as const,
              error: rawErrorText ?? event.text,
              errorSurface: failureSurface,
            }
          : {}),
      };
      upsertMessage(chatMsg);
    }),

    client.on('reasoning.delta', handleReasoningChunk),
    client.on('reasoning.available', handleReasoningChunk),

    client.on('session.title', (payload) => {
      const event = payload as SessionTitlePayload;
      if (!event?.sessionId) return;
      ensureSessionSlice(event.sessionId);
      patchSessionSlice(event.sessionId, { title: event.title });
      gatewaySessionsStore.set(
        gatewaySessionsStore.get().map((session) =>
          session.id === event.sessionId ? { ...session, title: event.title } : session,
        ),
      );
    }),
  ];
}

function mapSubagentStatus(
  eventName: string,
  data: Record<string, unknown>,
): SubagentSession['status'] {
  if (eventName === 'subagent.complete') {
    return data.failed === true || data.error ? 'failed' : 'completed';
  }
  if (eventName === 'subagent.spawn_requested') return 'spawning';
  return 'running';
}

function subscribeToolAndTelemetryEvents(
  client: NonNullable<ReturnType<typeof getRendererGatewayClient>>,
  isRelevantSession: (sessionId: string) => boolean,
): (() => void)[] {
  const handleSubagentEvent = (eventName: string, payload: unknown): void => {
    const event = payload as SubagentEventPayload;
    if (!event?.sessionId || !event.subagentId) return;
    const data = asRecord(event.data);
    const slice = ensureSessionSlice(event.sessionId);
    const nextItem: SubagentSession = {
      id: event.subagentId,
      parentSessionId: event.sessionId,
      name: event.name,
      role: typeof data.role === 'string' ? data.role : 'subagent',
      branchName: typeof data.branchName === 'string' ? data.branchName : undefined,
      worktreePath: typeof data.worktreePath === 'string' ? data.worktreePath : undefined,
      status: mapSubagentStatus(eventName, data),
      unreadCount: 0,
    };
    const nextList = [
      ...slice.subagents.filter((item) => item.id !== event.subagentId),
      nextItem,
    ];
    patchSessionSlice(event.sessionId, { subagents: nextList });
    sessionSubagentsStore.set({
      ...sessionSubagentsStore.get(),
      [event.sessionId]: nextList,
    });
  };

  const handleInboundWidgetStateDelta = (payload: unknown): void => {
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return;
    const record = payload as Record<string, unknown>;
    const widgetId = typeof record.widgetId === 'string' ? record.widgetId.trim() : '';
    if (!widgetId) return;
    if (Array.isArray(record.delta)) {
      applyRemoteWidgetStateDelta(widgetId, record.delta as readonly WidgetJsonPatchOp[]);
    }
  };

  return [
    registerWidgetStateSyncDispatcher((syncEvent) => {
      void client.notify('widget.state_changed', {
        ...syncEvent,
        type: 'STATE_DELTA',
      }).catch(() => {});
    }),

    client.on('widget.state_delta', handleInboundWidgetStateDelta),
    client.on('agent.widget.state_changed', handleInboundWidgetStateDelta),

    client.on('tool.start', (payload) => {
      const event = payload as ToolStartPayload;
      if (!event?.sessionId) return;
      const slice = ensureSessionSlice(event.sessionId);
      const nextTool: ToolCallExecution = {
        id: event.callId,
        toolName: event.name,
        args: event.args ?? {},
        status: 'running',
      };
      const nextLiveSteps =
        event.name === 'update_steps'
          ? normalizeSessionLiveSteps(event.args, slice.liveSteps)
          : slice.liveSteps;
      patchSessionSlice(event.sessionId, {
        toolCalls: [...slice.toolCalls.filter((t) => t.id !== event.callId), nextTool],
        ...(event.name === 'update_steps' ? { liveSteps: nextLiveSteps } : {}),
      });
      if (event.sessionId === chatSessionIdStore.get()) {
        updateReasoningPhase('executing');
        upsertMessage({ id: event.callId, role: 'tool', content: event.name, timestamp: Date.now() });
      }
    }),

    client.on('tool.generating', (payload) => {
      const event = payload as ToolGeneratingPayload;
      if (!event?.sessionId) return;
      const slice = ensureSessionSlice(event.sessionId);
      const updated = slice.toolCalls.map((tool) =>
        tool.id === event.callId
          ? { ...tool, status: 'running' as const, args: { ...tool.args, ...(event.argsDelta ?? {}) } }
          : tool,
      );
      patchSessionSlice(event.sessionId, { toolCalls: updated });
      if (event.sessionId === chatSessionIdStore.get()) {
        updateReasoningPhase('executing');
      }
    }),

    client.on('agent.widget.stream', (payload) => {
      const raw = asRecord(payload);
      const sessionId = typeof raw.sessionId === 'string' ? raw.sessionId : '';
      const widgetId = typeof raw.widgetId === 'string' ? raw.widgetId.trim() : '';
      if (!sessionId || !widgetId) return;

      const title = typeof raw.title === 'string' && raw.title.trim() ? raw.title.trim() : 'Prism Surface';
      const template = typeof raw.template === 'string' ? raw.template : undefined;
      const html = typeof raw.html === 'string' ? raw.html : undefined;
      const css = typeof raw.css === 'string' ? raw.css : undefined;
      const jsFunctions = typeof raw.jsFunctions === 'string' ? raw.jsFunctions : undefined;
      const rawCode = typeof raw.widgetCode === 'string' ? raw.widgetCode : undefined;
      const widgetCode =
        rawCode ??
        (html || css || jsFunctions
          ? assembleStreamingSandboxedDocument({ html, css, jsFunctions, title })
          : undefined);
      const report = isNonEmptyRecord(raw.report) ? raw.report : undefined;
      const isComplete = raw.status === 'complete' || raw.done === true;

      upsertDesktopWidget({
        id: widgetId,
        title,
        template,
        widgetCode,
        report,
        sessionId,
        state: { __streaming: !isComplete },
      });

      const existingPending = pendingTurnWidgetIds.get(sessionId) ?? [];
      if (!existingPending.includes(widgetId)) {
        pendingTurnWidgetIds.set(sessionId, [...existingPending, widgetId]);
      }

      const slice = ensureSessionSlice(sessionId);
      let latestAssistantIdx = -1;
      for (let i = slice.messages.length - 1; i >= 0; i -= 1) {
        if (slice.messages[i]?.role === 'assistant') {
          latestAssistantIdx = i;
          break;
        }
      }
      if (latestAssistantIdx >= 0) {
        const targetMsg = slice.messages[latestAssistantIdx]!;
        const mergedIds = Array.from(new Set([...(targetMsg.widgetIds ?? []), widgetId]));
        upsertSliceMessage(sessionId, {
          ...targetMsg,
          widgetIds: mergedIds,
        });
      }
    }),

    client.on('tool.complete', (payload) => {
      const event = payload as ToolCompletePayload;
      if (!event?.sessionId) return;
      const raw = asRecord(payload);
      const slice = ensureSessionSlice(event.sessionId);
      const existingTool = slice.toolCalls.find((tool) => tool.id === event.callId);
      const toolArgs = existingTool?.args ?? raw.args;
      const summary = event.summary ?? JSON.stringify(event.result);
      const hasExisting = Boolean(existingTool);
      const nextCalls: readonly ToolCallExecution[] = hasExisting
        ? slice.toolCalls.map((tool) =>
            tool.id === event.callId
              ? { ...tool, status: 'success', result: summary }
              : tool,
          )
        : [
            ...slice.toolCalls,
            {
              id: event.callId,
              toolName: event.name,
              args: isNonEmptyRecord(toolArgs) ? toolArgs : {},
              status: 'success',
              result: summary,
            },
          ];
      const resultRecord = tryParseJsonRecord(event.result) ?? {};
      if (event.name === 'zavorth_forge') {
        ingestForgeToolResult({
          toolName: event.name,
          result: event.result,
          output: event.summary,
        });
      }
      const nextLiveSteps =
        event.name === 'update_steps'
          ? normalizeSessionLiveSteps(
              Array.isArray(resultRecord.steps) ? resultRecord : toolArgs,
              slice.liveSteps,
            )
          : slice.liveSteps;
      patchSessionSlice(event.sessionId, {
        toolCalls: nextCalls,
        ...(event.name === 'update_steps' ? { liveSteps: nextLiveSteps } : {}),
      });
      const toolAttachments = normalizeIncomingAttachments(
        resultRecord.attachments ?? raw.attachments,
        resultRecord.mediaUrls ?? resultRecord.media_urls ?? raw.mediaUrls ?? raw.media_urls,
        event.callId,
      );
      if (toolAttachments.length > 0) {
        const existingPendingAtt = pendingTurnAttachments.get(event.sessionId) ?? [];
        pendingTurnAttachments.set(
          event.sessionId,
          normalizeIncomingAttachments([...existingPendingAtt, ...toolAttachments], undefined, event.callId),
        );
      }

      const toolWidgetIds = extractAndRegisterPrismWidgets({
        sessionId: event.sessionId,
        messageId: event.callId,
        toolName: event.name,
        toolArgs,
        toolResult: event.result,
        widgetSpec: raw.widgetSpec ?? raw.widget,
        widgetSpecs: raw.widgetSpecs ?? raw.widgets,
      });

      if (toolWidgetIds.length > 0) {
        const existingPendingWidgets = pendingTurnWidgetIds.get(event.sessionId) ?? [];
        pendingTurnWidgetIds.set(
          event.sessionId,
          Array.from(new Set([...existingPendingWidgets, ...toolWidgetIds])),
        );

        const latestSlice = ensureSessionSlice(event.sessionId);
        let latestAssistantIdx = -1;
        for (let i = latestSlice.messages.length - 1; i >= 0; i -= 1) {
          if (latestSlice.messages[i]?.role === 'assistant') {
            latestAssistantIdx = i;
            break;
          }
        }
        if (latestAssistantIdx >= 0) {
          const targetMsg = latestSlice.messages[latestAssistantIdx]!;
          const mergedIds = Array.from(new Set([...(targetMsg.widgetIds ?? []), ...toolWidgetIds]));
          const mergedAtts =
            toolAttachments.length > 0
              ? normalizeIncomingAttachments(
                  [...(targetMsg.attachments ?? []), ...toolAttachments],
                  undefined,
                  targetMsg.id,
                )
              : targetMsg.attachments;
          upsertSliceMessage(event.sessionId, {
            ...targetMsg,
            widgetIds: mergedIds,
            ...(mergedAtts && mergedAtts.length > 0 ? { attachments: mergedAtts } : {}),
          });
        }
      }

      if (event.sessionId === chatSessionIdStore.get()) {
        if (toolWidgetIds.length > 0) {
          const currentChat = chatMessagesStore.get();
          let latestChatAssistantIdx = -1;
          for (let i = currentChat.length - 1; i >= 0; i -= 1) {
            if (currentChat[i]?.role === 'assistant') {
              latestChatAssistantIdx = i;
              break;
            }
          }
          if (latestChatAssistantIdx >= 0) {
            const targetChatMsg = currentChat[latestChatAssistantIdx]!;
            const mergedIds = Array.from(
              new Set([...(targetChatMsg.widgetIds ?? []), ...toolWidgetIds]),
            );
            const mergedAtts =
              toolAttachments.length > 0
                ? normalizeIncomingAttachments(
                    [...(targetChatMsg.attachments ?? []), ...toolAttachments],
                    undefined,
                    targetChatMsg.id,
                  )
                : targetChatMsg.attachments;
            upsertMessage({
              ...targetChatMsg,
              widgetIds: mergedIds,
              ...(mergedAtts && mergedAtts.length > 0 ? { attachments: mergedAtts } : {}),
            });
          }
        }

        upsertMessage({
          id: event.callId,
          role: 'tool',
          content: summary,
          timestamp: Date.now(),
          ...(toolAttachments.length > 0 ? { attachments: toolAttachments } : {}),
          ...(toolWidgetIds.length > 0 ? { widgetIds: toolWidgetIds } : {}),
        });
      }
    }),

    client.on('session.usage', (payload) => {
      const event = payload as SessionUsagePayload;
      if (!event?.sessionId) return;
      const slice = ensureSessionSlice(event.sessionId);
      patchSessionSlice(event.sessionId, {
        usage: {
          inputTokens: event.inputTokens,
          outputTokens: event.outputTokens,
          totalTokens: event.totalTokens,
          estimatedCostUsd: event.estimatedCostUsd,
        },
      });
      recordGatewaySessionUsage({
        sessionId: event.sessionId,
        model: slice.model || 'default',
        inputTokens: event.inputTokens,
        outputTokens: event.outputTokens,
        totalTokens: event.totalTokens,
        estimatedCostUsd: event.estimatedCostUsd,
      });
      if (isRelevantSession(event.sessionId)) {
        const extra = event as SessionUsagePayload & {
          readonly tokensPerSecond?: number | null;
          readonly cacheHitRate?: number | null;
        };
        sessionUsageTelemetryStore.set({
          inputTokens: event.inputTokens,
          outputTokens: event.outputTokens,
          totalTokens: event.totalTokens,
          estimatedCostUsd: event.estimatedCostUsd ?? null,
          tokensPerSecond: extra.tokensPerSecond ?? null,
          cacheHitRate: extra.cacheHitRate ?? null,
        });
      }
    }),

    client.on('subagent.start', (p) => {
      handleSubagentEvent('subagent.start', p);
      const ev = p as SubagentEventPayload;
      if (ev?.sessionId && isRelevantSession(ev.sessionId)) {
        activeSubagentStatusItems.set(ev.subagentId, {
          id: ev.subagentId,
          label: ev.name || ev.subagentId,
          status: 'running',
        });
        updateStatusStackGroup({
          kind: 'subagents',
          title: 'Subagents',
          items: Array.from(activeSubagentStatusItems.values()),
        });
      }
    }),
    client.on('subagent.progress', (p) => handleSubagentEvent('subagent.progress', p)),
    client.on('subagent.thinking', (p) => handleSubagentEvent('subagent.thinking', p)),
    client.on('subagent.tool', (p) => handleSubagentEvent('subagent.tool', p)),
    client.on('subagent.spawn_requested', (p) => {
      handleSubagentEvent('subagent.spawn_requested', p);
      const ev = p as SubagentEventPayload;
      if (ev?.sessionId && isRelevantSession(ev.sessionId)) {
        activeSubagentStatusItems.set(ev.subagentId, {
          id: ev.subagentId,
          label: ev.name || ev.subagentId,
          status: 'pending',
        });
        updateStatusStackGroup({
          kind: 'subagents',
          title: 'Subagents',
          items: Array.from(activeSubagentStatusItems.values()),
        });
      }
    }),
    client.on('subagent.complete', (p) => {
      handleSubagentEvent('subagent.complete', p);
      const ev = p as SubagentEventPayload;
      if (ev?.sessionId && isRelevantSession(ev.sessionId)) {
        activeSubagentStatusItems.set(ev.subagentId, {
          id: ev.subagentId,
          label: ev.name || ev.subagentId,
          status: 'done',
        });
        updateStatusStackGroup({
          kind: 'subagents',
          title: 'Subagents',
          items: Array.from(activeSubagentStatusItems.values()),
        });
      }
    }),

    client.on('task.update', (payload) => {
      const event = payload as { readonly sessionId: string; readonly task: unknown };
      if (!event?.sessionId) return;
      const taskRecord = asRecord(event.task);
      const id = typeof taskRecord.id === 'string' ? taskRecord.id : `task-${Date.now()}`;
      const rawStatus = taskRecord.status;
      const status: BackgroundTask['status'] =
        rawStatus === 'completed' || rawStatus === 'failed' ? rawStatus : 'running';
      const rawType = taskRecord.type;
      const type: BackgroundTask['type'] =
        rawType === 'subagent' || rawType === 'watch' || rawType === 'build' ? rawType : 'command';
      const task: BackgroundTask = {
        id,
        title: typeof taskRecord.title === 'string' ? taskRecord.title : 'Task',
        type,
        startedAt: typeof taskRecord.startedAt === 'number' ? taskRecord.startedAt : Date.now(),
        status,
        logs: Array.isArray(taskRecord.logs)
          ? taskRecord.logs.filter((entry): entry is string => typeof entry === 'string')
          : undefined,
      };
      const slice = ensureSessionSlice(event.sessionId);
      const nextTasks = [...slice.activeTasks.filter((item) => item.id !== task.id), task];
      patchSessionSlice(event.sessionId, { activeTasks: nextTasks });
      sessionTasksStore.set({
        ...sessionTasksStore.get(),
        [event.sessionId]: nextTasks,
      });
      if (isRelevantSession(event.sessionId)) {
        activeTaskStatusItems.set(task.id, {
          id: task.id,
          label: task.title,
          status:
            status === 'completed' ? 'done' : status === 'failed' ? 'error' : 'running',
        });
        updateStatusStackGroup({
          kind: 'todos',
          title: 'Tasks',
          items: Array.from(activeTaskStatusItems.values()),
        });
      }
    }),

    client.on('status.update', (payload) => {
      const event = payload as StatusUpdatePayload & {
        readonly kind?: string;
        readonly progress?: number;
      };
      if (!event?.sessionId) return;
      ensureSessionSlice(event.sessionId);
      patchSessionSlice(event.sessionId, { statusMessage: event.message });
      sessionStatusUpdatesStore.set({
        ...sessionStatusUpdatesStore.get(),
        [event.sessionId]: event,
      });
      if (event.kind === 'goal') {
        applyGoalStatusText(event.sessionId, event.message ?? '');
      }
      if (isRelevantSession(event.sessionId) && event.kind === 'compacting') {
        compactionNoticeStore.set({
          active: true,
          tokensSummarized: typeof event.progress === 'number' ? event.progress : 0,
        });
      }
    }),

    client.on('message.reaction', (payload) => {
      const event = payload as {
        readonly sessionId?: string;
        readonly rowId?: string | number;
        readonly reaction?: string;
      };
      if (!event?.sessionId || !event.rowId) return;
      if (typeof event.reaction !== 'string' || !event.reaction.trim()) return;
      if (!isRelevantSession(event.sessionId)) return;
      applyIncomingAgentReaction(String(event.rowId), event.reaction);
    }),

    client.on('todo.updated', (payload) => {
      const event = payload as {
        readonly sessionId?: string;
        readonly todos?: readonly unknown[];
        readonly revision?: number;
      };
      if (!event?.sessionId) return;
      const slice = ensureSessionSlice(event.sessionId);
      const nextLiveSteps = normalizeSessionLiveSteps(event, slice.liveSteps);
      patchSessionSlice(event.sessionId, { liveSteps: nextLiveSteps });

      const raw = asRecord(payload);
      const current = $todosBySession.get()[event.sessionId] ?? [];
      const todos = nextTodosFromEvent(current, {
        ...(Array.isArray(event.todos) ? { todos: event.todos } : {}),
        ...(raw.result !== undefined ? { result: raw.result } : {}),
        ...(raw.args !== undefined ? { args: raw.args } : {}),
        ...(raw.arguments !== undefined ? { arguments: raw.arguments } : {}),
      });
      if (!todos) return;
      const revision =
        typeof event.revision === 'number'
          ? event.revision
          : typeof raw.revision === 'number'
            ? raw.revision
            : null;
      setSessionTodos(event.sessionId, todos, revision);
    }),

    client.on('session.info', (payload) => {
      const event = payload as SessionLiveInfo;
      if (!event?.sessionId) return;
      ensureSessionSlice(event.sessionId);
      patchSessionSlice(event.sessionId, {
        title: event.title,
        model: event.model ?? '',
        busy: event.status === 'streaming' || event.status === 'active',
      });
    }),

    client.on('session.snapshot', (payload) => {
      const event = payload as {
        readonly sessionId: string;
        readonly state?: { readonly snapshot?: { readonly messages?: readonly unknown[] } };
        readonly snapshot?: { readonly messages?: readonly unknown[] };
      };
      if (!event?.sessionId) return;
      const messages = event.snapshot?.messages ?? event.state?.snapshot?.messages;
      if (!Array.isArray(messages)) return;

      const hydrated: ChatMessage[] = messages.map((row, idx) => {
        const message = asRecord(row);
        const rawRole = message.role;
        const role =
          rawRole === 'user' || rawRole === 'tool' || rawRole === 'system' ? rawRole : 'assistant';
        const createdAt = typeof message.createdAt === 'string' ? message.createdAt : undefined;
        const msgId = String(message.id ?? message.rowId ?? `${event.sessionId}-msg-${idx}`);
        const attachments = normalizeIncomingAttachments(
          message.attachments,
          message.mediaUrls ?? message.media_urls,
          msgId,
        );
        const rawToolCalls = Array.isArray(message.toolCalls)
          ? message.toolCalls
          : Array.isArray(message.tool_calls)
            ? message.tool_calls
            : undefined;
        const existingWidgetIds = Array.isArray(message.widgetIds)
          ? message.widgetIds.filter(
              (id): id is string => typeof id === 'string' && id.trim().length > 0,
            )
          : [];
        const extractedWidgetIds = extractAndRegisterPrismWidgets({
          sessionId: event.sessionId,
          messageId: msgId,
          toolName: typeof message.toolName === 'string' ? message.toolName : undefined,
          toolArgs: message.toolArgs,
          toolResult: message.toolResult,
          widgetSpec: message.widgetSpec ?? message.widget,
          widgetSpecs: message.widgetSpecs ?? message.widgets,
          toolCalls: rawToolCalls,
        });
        const widgetIds = Array.from(new Set([...existingWidgetIds, ...extractedWidgetIds]));
        const thoughts =
          typeof message.thoughts === 'string'
            ? message.thoughts
            : typeof message.reasoning === 'string'
              ? message.reasoning
              : undefined;
        return {
          id: String(message.id ?? message.rowId ?? ''),
          role,
          content: String(message.content ?? message.text ?? ''),
          timestamp: createdAt ? Date.parse(createdAt) || Date.now() : Date.now(),
          ...(thoughts ? { thoughts } : {}),
          ...(rawToolCalls ? { toolCalls: rawToolCalls } : {}),
          ...(attachments.length > 0 ? { attachments } : {}),
          ...(widgetIds.length > 0 ? { widgetIds } : {}),
        };
      });

      const slice = ensureSessionSlice(event.sessionId);
      publishSessionSlice(event.sessionId, {
        ...slice,
        messages: hydrated.map(toWorkspaceMessage),
      });

      if (event.sessionId === chatSessionIdStore.get()) {
        chatMessagesStore.set(hydrated);
      }
    }),

    client.on('permission.request', (payload) => {
      const event = payload as { readonly sessionId?: string };
      void loadApprovalsFromGateway(event.sessionId);
    }),

    client.on('request.cancel', (payload) => {
      const event = payload as RequestCancelPayload;
      if (!event?.requestId) return;
      rejectServerRequest(event.requestId, event.reason ?? 'Request cancelled');
    }),

    client.on('error', (payload) => {
      const event = payload as ErrorPayload;
      if (!event?.sessionId) return;
      const eventSessionId = event.sessionId;
      ensureSessionSlice(event.sessionId);
      if (!event.recoverable) {
        const isRelevant =
          event.sessionId === chatSessionIdStore.get() ||
          Boolean(activeGroupMembersStore.get()?.includes(event.sessionId));
        markLatestUserMessageDeliveryStatus(event.sessionId, 'failed', isRelevant);
        if (!isRelevant) {
          void import('../session/sessionUnreadStore').then((m) => {
            m.markSessionFailed(eventSessionId);
          });
        }
      }
      patchSessionSlice(event.sessionId, {
        statusMessage: event.recoverable ? event.message : null,
        ...(event.recoverable ? {} : { busy: false, awaitingResponse: false }),
      });
      if (!event.recoverable && event.sessionId === chatSessionIdStore.get()) {
        chatStreamingStore.set(false);
      }
    }),
  ];
}

/** Subscribes all live gateway chat, room, reasoning, tool, usage, subagent, task, and status events. */
export function setupChatEventHandlers(
  clientOverride?: NonNullable<ReturnType<typeof getRendererGatewayClient>>,
): () => void {
  activeChatHandlersCleanup?.();
  activeChatHandlersCleanup = null;

  const client = clientOverride ?? getRendererGatewayClient();
  if (!client) {
    rendererLogger.warn('[GatewayStores] No gateway client for chat events');
    return () => {};
  }

  const isRelevantSession = (sessionId: string): boolean => {
    if (sessionId === chatSessionIdStore.get()) return true;
    const members = activeGroupMembersStore.get();
    return members !== null && members.includes(sessionId as SessionId);
  };

  const unsubscribers = [
    client.on('gateway.ready', (payload) => {
      const readySessionId =
        typeof (payload as { sessionId?: unknown } | null)?.sessionId === 'string'
          ? String((payload as { sessionId: string }).sessionId)
          : '';
      const activeId = chatSessionIdStore.get();
      if (activeId) {
        const staleActivation =
          readySessionId.length > 0 && readySessionId !== activeId;
        const alreadySubscribed =
          subscribedSessionIds.has(activeId) ||
          pendingSessionSubscriptions.has(activeId);
        if (staleActivation || !alreadySubscribed) {
          void subscribeSessionOnClient(client, activeId);
        }
        return;
      }
      for (const memberSessionId of activeGroupMembersStore.get() ?? []) {
        if (
          !subscribedSessionIds.has(memberSessionId) &&
          !pendingSessionSubscriptions.has(memberSessionId)
        ) {
          void subscribeSessionOnClient(client, memberSessionId);
        }
      }
    }),
    client.on('disconnected', () => {
      subscriptionEpoch += 1;
      subscribedSessionIds.clear();
      pendingSessionSubscriptions.clear();
    }),
    ...subscribeRoomEvents(client),
    ...subscribeMessageAndReasoningEvents(client, isRelevantSession),
    ...subscribeToolAndTelemetryEvents(client, isRelevantSession),
  ];

  hydrateTodosFromStorage();
  unsubscribers.push($todosBySession.listen(syncTodoStatusStack));
  syncTodoStatusStack();

  const cleanup = () => {
    for (const unsub of unsubscribers) {
      unsub();
    }
    if (activeChatHandlersCleanup === cleanup) {
      activeChatHandlersCleanup = null;
    }
  };
  activeChatHandlersCleanup = cleanup;
  return cleanup;
}

export function openChatSession(sessionId: string): void {
  if (
    chatSessionIdStore.get() === sessionId &&
    activeGroupIdStore.get() === null &&
    chatMessagesStore.get().length > 0
  ) {
    const client = getRendererGatewayClient();
    if (client && client.state === 'connected') {
      void subscribeSessionOnClient(client, sessionId);
    }
    return;
  }
  chatSessionIdStore.set(sessionId);
  $activeSliceSessionId.set(sessionId);
  activeGroupIdStore.set(null);
  activeGroupMembersStore.set(null);
  activeTaskStatusItems.clear();
  activeSubagentStatusItems.clear();
  syncTodoStatusStack();
  chatMessagesStore.set([]);
  chatStreamingStore.set(false);
  roomMessagesStore.set([]);
  roomRoutingStore.set([]);

  const slice = getSessionSlice(sessionId);
  if (slice) {
    chatMessagesStore.set(
      slice.messages.map((item) => {
        const extractedWidgetIds = extractAndRegisterPrismWidgets({
          sessionId,
          messageId: item.id,
          toolCalls: item.toolCalls,
        });
        const mergedWidgetIds = Array.from(
          new Set([...(item.widgetIds ?? []), ...extractedWidgetIds]),
        );
        return {
          id: item.id,
          role: item.role,
          content: item.content,
          timestamp: item.timestamp,
          thoughts: item.thoughts,
          ...(item.toolCalls && item.toolCalls.length > 0 ? { toolCalls: item.toolCalls } : {}),
          ...(item.attachments && item.attachments.length > 0
            ? { attachments: item.attachments }
            : {}),
          ...(mergedWidgetIds.length > 0 ? { widgetIds: mergedWidgetIds } : {}),
        };
      }),
    );
  }

  const client = getRendererGatewayClient();
  if (client && client.state === 'connected') {
    subscribeSessionOnClient(client, sessionId);
  }
}

export function closeChatSession(): void {
  chatSessionIdStore.set(null);
  $activeSliceSessionId.set(null);
  activeGroupIdStore.set(null);
  activeGroupMembersStore.set(null);
  chatMessagesStore.set([]);
  chatStreamingStore.set(false);
  roomMessagesStore.set([]);
  roomRoutingStore.set([]);
}

// ============================================================================
// Groups Store (Real Gateway Session Groups)
// ============================================================================

export const gatewayGroupsStore = atom<readonly BotGroupSummary[]>([]);
export const groupsLoadingStore = atom<boolean>(false);
export const groupsLoadedStore = atom<boolean>(false);
export const groupsErrorStore = atom<string | null>(null);

export async function loadGroupsFromGateway(): Promise<void> {
  groupsLoadingStore.set(true);
  groupsErrorStore.set(null);
  try {
    const groups = await getWorkspaceGatewayPort().listGroups();
    gatewayGroupsStore.set(groups);
    groupsLoadedStore.set(true);
  } catch (error) {
    groupsErrorStore.set(formatError(error, 'Failed to load groups'));
    rendererLogger.error('[GatewayStores] Failed to load groups:', error);
  } finally {
    groupsLoadingStore.set(false);
  }
}

export async function createGatewayGroup(
  name: string,
  memberIds: readonly string[],
  routing: GroupRoutingPolicy = 'everyone',
): Promise<BotGroupSummary> {
  const mapped = await getWorkspaceGatewayPort().createGroup({ name, memberIds, routing });
  gatewayGroupsStore.set([...gatewayGroupsStore.get(), mapped]);
  return mapped;
}

export async function updateGatewayGroupRules(
  groupId: string,
  patch: RoomRulePatch,
): Promise<BotGroupSummary> {
  const mapped = await getWorkspaceGatewayPort().updateGroupRules(groupId, patch);
  gatewayGroupsStore.set(
    gatewayGroupsStore.get().map((item) => (item.id === mapped.id ? mapped : item)),
  );
  return mapped;
}

export function sendRoomMessageToGateway(
  groupId: string,
  content: string,
  attachments?: readonly ChatAttachment[],
): Promise<RoomSendResult> {
  return getWorkspaceGatewayPort().sendRoomMessage(groupId, content, attachments);
}

export function sendConversationMessageToGateway(
  params: ConversationSendWireParams,
): Promise<ConversationSendWireResult> {
  return getWorkspaceGatewayPort().sendConversationMessage(params);
}

export function sendChatMessage(
  content: string,
  attachments?: readonly ChatAttachment[],
): Promise<SessionSendResult | RoomSendResult | readonly SessionSendResult[]> {
  const groupId = activeGroupIdStore.get();
  if (groupId) {
    chatStreamingStore.set(true);
    return sendRoomMessageToGateway(groupId, content, attachments).then(
      (result) => {
        const accepted =
          Array.isArray(result?.assignments) && result.assignments.some((item) => item.ok);
        if (!accepted) {
          chatStreamingStore.set(false);
          throw new Error('The room did not accept delivery to any member session.');
        }
        appendMessage({
          id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          role: 'user',
          content,
          timestamp: Date.now(),
          ...(attachments && attachments.length > 0 ? { attachments } : {}),
        });
        return result;
      },
      (error: unknown) => {
        chatStreamingStore.set(false);
        throw error;
      },
    );
  }

  const sessionId = chatSessionIdStore.get();
  if (!sessionId) {
    throw new Error('No active chat session');
  }
  chatStreamingStore.set(true);

  return sendMessageToGateway(sessionId, content, attachments);
}

// ============================================================================
// Approvals Store (Unified RPC Approvals + Server Request Approvals)
// ============================================================================

export const approvalsStore = atom<readonly Record<string, unknown>[]>([]);
export const approvalsLoadingStore = atom<boolean>(false);
export const approvalsErrorStore = atom<string | null>(null);

function serverRequestToApprovalRecord(
  request: ReturnType<typeof serverRequestsStore.get>[number],
): Record<string, unknown> | null {
  if (request.kind !== 'approval') return null;
  const raw = asRecord(request.rawParams);
  const nestedApproval = asRecord(raw.approval);
  return {
    id: typeof nestedApproval.id === 'string' ? nestedApproval.id : request.id,
    requestId: request.id,
    sessionId: request.sessionId,
    title: request.title,
    description: request.description,
    toolName: request.toolName,
    command: request.command,
    riskLevel: request.riskLevel,
    scopeOptions: request.scopeOptions,
    defaultScope: request.defaultScope,
    ...(request.questions ? { questions: request.questions } : {}),
    ...(request.allowDefer ? { allowDefer: request.allowDefer } : {}),
    source: 'server-request',
  };
}

function mergeApprovalsWithServerRequests(
  gatewayPending: readonly Record<string, unknown>[],
): readonly Record<string, unknown>[] {
  const fromRequests = serverRequestsStore
    .get()
    .map(serverRequestToApprovalRecord)
    .filter((entry): entry is Record<string, unknown> => entry !== null);

  if (fromRequests.length === 0) return gatewayPending;
  const seenIds = new Set(gatewayPending.map((item) => String(item.id ?? item.requestId ?? '')));
  const uniqueRequests = fromRequests.filter(
    (entry) => !seenIds.has(String(entry.id ?? entry.requestId ?? '')),
  );
  return [...uniqueRequests, ...gatewayPending];
}

export async function loadApprovalsFromGateway(sessionId?: string): Promise<void> {
  approvalsLoadingStore.set(true);
  approvalsErrorStore.set(null);
  try {
    const pending = await getWorkspaceGatewayPort().listApprovals(
      sessionId ?? chatSessionIdStore.get() ?? undefined,
    );
    approvalsStore.set(mergeApprovalsWithServerRequests(pending));
  } catch (error) {
    approvalsErrorStore.set(formatError(error, 'Failed to load approvals'));
    approvalsStore.set(mergeApprovalsWithServerRequests([]));
    rendererLogger.error('[GatewayStores] Failed to load approvals:', error);
  } finally {
    approvalsLoadingStore.set(false);
  }
}

export async function resolveGatewayApproval(
  approvalId: string,
  decision: 'approve' | 'reject',
  sessionId?: string,
  options?: {
    readonly scope?: 'once' | 'session' | 'duration' | 'always';
    readonly customResponse?: string;
    readonly answers?: readonly {
      readonly questionId: string;
      readonly selectedOptionIds: readonly string[];
      readonly writeInText?: string;
    }[];
  },
): Promise<void> {
  const matchingServerReq = serverRequestsStore.get().find((item) => {
    if (item.kind !== 'approval') return false;
    if (item.id === approvalId) return true;
    const raw = asRecord(item.rawParams);
    const nested = asRecord(raw.approval);
    return nested.id === approvalId;
  });

  if (matchingServerReq) {
    resolveApprovalServerRequest(matchingServerReq.id, {
      choice: decision === 'approve' ? 'allow' : 'deny',
      ...(options?.scope ? { scope: options.scope } : {}),
      ...(options?.customResponse ? { customResponse: options.customResponse } : {}),
      ...(options?.answers ? { answers: options.answers } : {}),
    });
    approvalsStore.set(
      approvalsStore.get().filter(
        (item) => item.id !== approvalId && item.requestId !== matchingServerReq.id,
      ),
    );
    return;
  }

  await getWorkspaceGatewayPort().resolveApproval({
    approvalId,
    decision,
    sessionId: sessionId ?? chatSessionIdStore.get() ?? undefined,
  });
  await loadApprovalsFromGateway(sessionId);
}

// ============================================================================
// Connection Status Store
// ============================================================================

export const gatewayConnectionStateStore = atom<ConnectionState>('disconnected');

/** Synchronizes raw transport state to both connection stores. */
export function syncGatewayConnectionState(state: ConnectionState): WorkspaceConnectionStatus {
  gatewayConnectionStateStore.set(state);
  const mapped = mapConnectionState(state);
  workspaceConnectionStatusStore.set(mapped);
  return mapped;
}

export function setupConnectionStatusHandlers(): () => void {
  const client = getRendererGatewayClient();
  if (!client) return () => {};

  const unsubReady = client.on('gateway.ready', () => {
    syncGatewayConnectionState(client.state);
  });

  const unsubServerRequests = serverRequestsStore.subscribe(() => {
    const gatewayItems = approvalsStore
      .get()
      .filter((item) => item.source !== 'server-request');
    approvalsStore.set(mergeApprovalsWithServerRequests(gatewayItems));
  });

  return () => {
    unsubReady();
    unsubServerRequests();
  };
}

export async function loadOlderGatewayMessages(target: { readonly id: string }): Promise<void> {
  await loadRoomHistory(target.id);
}

export function resetGatewayBoundStoresForProfileSwitch(): void {
  closeChatSession();
  botsStore.set([]);
  botsLoadingStore.set(false);
  botsErrorStore.set(null);
  gatewaySessionsStore.set([]);
  gatewaySessionsLoadingStore.set(false);
  gatewaySessionsErrorStore.set(null);
  gatewayGroupsStore.set([]);
  groupsLoadingStore.set(false);
  groupsErrorStore.set(null);
  approvalsStore.set([]);
  approvalsLoadingStore.set(false);
  approvalsErrorStore.set(null);
}

export async function reloadGatewayBoundStoresForProfileSwitch(): Promise<void> {
  resetGatewayBoundStoresForProfileSwitch();
  await Promise.allSettled([
    loadBotsFromGateway(),
    loadSessionsFromGateway(),
    loadGroupsFromGateway(),
    loadApprovalsFromGateway(),
  ]);
}
