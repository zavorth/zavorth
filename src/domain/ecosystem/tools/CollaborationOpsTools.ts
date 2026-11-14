import { z } from 'zod';
import {
  IZavorthTool,
  ToolCategory,
  ToolDangerLevel,
  ToolExecutionResult,
} from '../tool-runtime/types/IZavorthTool.js';
import { ParticipantIdentityService } from '../../channels/application/identity/ParticipantIdentityService.js';
import { ShareLinkGatewayService } from '../../../domain/workspace/sharing/ShareLinkGatewayService.js';
import { TranscriptLibraryService } from '../../../domain/sessions/transcripts/TranscriptLibraryService.js';
import { SafeUpgradeService } from '../../../domain/workspace/maintenance/SafeUpgradeService.js';
import { EnvironmentDiscoveryService } from '../../../domain/workspace/onboarding/EnvironmentDiscoveryService.js';
import { ContextPressureTelemetryService } from '../../../domain/observability/diagnostics/ContextPressureTelemetryService.js';
import type { CanonicalChannelPlatform } from '../../channels/domain/contracts/ChannelMessageContract.js';
import { CHANNEL_IDS } from '../../channels/catalog/ChannelIdentifiers.js';

// Singletons for runtime tools
const participantService = new ParticipantIdentityService();
const shareService = new ShareLinkGatewayService();
const transcriptService = new TranscriptLibraryService();
const upgradeService = new SafeUpgradeService();
const discoveryService = new EnvironmentDiscoveryService();
const diagnosticsService = new ContextPressureTelemetryService();

// 1. ParticipantManageTool
export class ParticipantManageTool implements IZavorthTool {
  public readonly name = 'participant_manage';
  public readonly description =
    'Manages and queries group conversation participants across channels (Telegram, Discord, Slack, WhatsApp), attributes turns, and generates roster overviews.';
  public readonly category: ToolCategory = 'INTERNAL';
  public readonly dangerLevel: ToolDangerLevel = 'safe';
  public readonly requiresPermission = false;

  public readonly schema = z.object({
    action: z.enum(['register', 'get', 'list', 'attribute', 'roster']).describe('Participant action.'),
    platform: z.enum(['web', CHANNEL_IDS.telegram, CHANNEL_IDS.discord, 'slack', 'whatsapp', 'signal', 'imessage', 'teams', 'email', 'api']).describe('Channel platform.'),
    chatId: z.string().describe('Chat or thread identifier.'),
    userId: z.string().optional().describe('User identifier within the channel.'),
    displayName: z.string().optional().describe('Human readable display name.'),
    username: z.string().optional().describe('Handle or username.'),
    rawText: z.string().optional().describe('Text of the conversational turn to attribute.'),
    isGroup: z.boolean().optional().describe('Whether the interaction is in a multi-user group chat.'),
  });

  constructor(private readonly service: ParticipantIdentityService = participantService) {}

  public async execute(params: Record<string, unknown>): Promise<ToolExecutionResult> {
    const action = String(params.action || '');
    const platform = String(params.platform || 'web') as CanonicalChannelPlatform;
    const chatId = String(params.chatId || '');
    const userId = String(params.userId || '');

    switch (action) {
      case 'register': {
        if (!userId) {
          return { success: false, error: 'userId is required to register a participant.' };
        }
        const record = this.service.registerOrUpdate({
          platform,
          chatId,
          userId,
          displayName: typeof params.displayName === 'string' ? params.displayName : undefined,
          username: typeof params.username === 'string' ? params.username : undefined,
        });
        return { success: true, message: `Participant '${record.displayName}' registered.`, data: record };
      }
      case 'get': {
        if (!userId) {
          return { success: false, error: 'userId is required.' };
        }
        const record = this.service.getParticipant(platform, chatId, userId);
        return { success: Boolean(record), data: record };
      }
      case 'list': {
        const participants = this.service.listParticipants(platform, chatId);
        return { success: true, data: { participants, total: participants.length } };
      }
      case 'attribute': {
        if (!userId) {
          return { success: false, error: 'userId is required.' };
        }
        const result = this.service.attributeTurn({
          platform,
          chatId,
          userId,
          rawText: String(params.rawText || ''),
          isGroup: typeof params.isGroup === 'boolean' ? params.isGroup : undefined,
        });
        return { success: true, message: 'Turn attributed.', data: result };
      }
      case 'roster': {
        const roster = this.service.formatGroupRoster(platform, chatId);
        return { success: true, message: roster || 'No participants registered for this chat.', data: { roster } };
      }
      default:
        return { success: false, error: `Unsupported action '${action}'` };
    }
  }
}

// 2. ShareLinkManageTool
export class ShareLinkManageTool implements IZavorthTool {
  public readonly name = 'share_link_manage';
  public readonly description =
    'Generates and manages revocable, time-limited read-only share links for sessions, transcripts, and artifacts with audit receipts.';
  public readonly category: ToolCategory = 'INTERNAL';
  public readonly dangerLevel: ToolDangerLevel = 'moderate';
  public readonly requiresPermission = false;

  public readonly schema = z.object({
    action: z.enum(['create', 'get', 'revoke', 'list', 'clean_expired']).describe('Share link action.'),
    kind: z.enum(['session', 'transcript', 'artifact']).optional().describe('Target kind to share.'),
    targetId: z.string().optional().describe('ID of session, transcript, or artifact.'),
    token: z.string().optional().describe('Share token (for get or revoke).'),
    shareId: z.string().optional().describe('Share ID (for revoke).'),
    expiresInHours: z.number().optional().describe('TTL in hours (e.g. 24). Omit for no expiration.'),
    label: z.string().optional().describe('Human readable label.'),
    payload: z.record(z.string(), z.unknown()).optional().describe('Read-only data payload to attach.'),
  });

  constructor(private readonly service: ShareLinkGatewayService = shareService) {}

  public async execute(params: Record<string, unknown>): Promise<ToolExecutionResult> {
    const action = String(params.action || '');

    switch (action) {
      case 'create': {
        if (!params.kind || !params.targetId) {
          return { success: false, error: 'kind and targetId are required to create a share link.' };
        }
        const record = this.service.createShareLink({
          kind: params.kind as 'session' | 'transcript' | 'artifact',
          targetId: String(params.targetId),
          payload: (params.payload as Record<string, unknown>) || {},
          label: typeof params.label === 'string' ? params.label : undefined,
          expiresInHours: typeof params.expiresInHours === 'number' ? params.expiresInHours : undefined,
        });
        return {
          success: true,
          message: `Created share link for ${record.kind} '${record.targetId}'.`,
          data: record,
        };
      }
      case 'get': {
        if (!params.token) {
          return { success: false, error: 'token is required.' };
        }
        const res = this.service.getShareLink(String(params.token));
        return { success: res.valid, data: res };
      }
      case 'revoke': {
        const idOrToken = String(params.shareId || params.token || '');
        if (!idOrToken) {
          return { success: false, error: 'shareId or token is required to revoke.' };
        }
        const revoked = this.service.revoke(idOrToken);
        return { success: revoked, message: revoked ? 'Share link revoked.' : 'Share link not found.' };
      }
      case 'list': {
        const shares = this.service.listShares();
        return { success: true, data: { shares, total: shares.length } };
      }
      case 'clean_expired': {
        const cleaned = this.service.cleanExpired();
        return { success: true, message: `Cleaned ${cleaned} expired share link(s).`, data: { cleaned } };
      }
      default:
        return { success: false, error: `Unsupported action '${action}'` };
    }
  }
}

// 3. TranscriptManageTool
export class TranscriptManageTool implements IZavorthTool {
  public readonly name = 'transcript_manage';
  public readonly description =
    'Indexes, searches across past sessions, and exports transcripts in Markdown, JSON, or plain text formats.';
  public readonly category: ToolCategory = 'INTERNAL';
  public readonly dangerLevel: ToolDangerLevel = 'safe';
  public readonly requiresPermission = false;

  public readonly schema = z.object({
    action: z.enum(['get', 'list', 'search', 'export']).describe('Transcript action.'),
    sessionId: z.string().optional().describe('Session identifier.'),
    query: z.string().optional().describe('Search query string.'),
    format: z.enum(['markdown', 'json', 'text']).optional().describe('Export format.'),
    limit: z.number().optional().describe('Maximum results to return.'),
  });

  constructor(private readonly service: TranscriptLibraryService = transcriptService) {}

  public async execute(params: Record<string, unknown>): Promise<ToolExecutionResult> {
    const action = String(params.action || '');

    switch (action) {
      case 'get': {
        if (!params.sessionId) {
          return { success: false, error: 'sessionId is required.' };
        }
        const transcript = this.service.getSession(String(params.sessionId));
        return { success: Boolean(transcript), data: transcript };
      }
      case 'list': {
        const limit = typeof params.limit === 'number' ? params.limit : 50;
        const sessions = this.service.listSessions(limit);
        return { success: true, data: { sessions, total: sessions.length } };
      }
      case 'search': {
        if (!params.query) {
          return { success: false, error: 'query is required.' };
        }
        const results = this.service.search(String(params.query), {
          limit: typeof params.limit === 'number' ? params.limit : 20,
        });
        return { success: true, data: { results, count: results.length } };
      }
      case 'export': {
        if (!params.sessionId) {
          return { success: false, error: 'sessionId is required.' };
        }
        const format = (params.format as 'markdown' | 'json' | 'text') || 'markdown';
        const exported = this.service.exportTranscript(String(params.sessionId), format);
        return { success: true, data: { content: exported, format } };
      }
      default:
        return { success: false, error: `Unsupported action '${action}'` };
    }
  }
}

// 4. SystemUpgradeTool
export class SystemUpgradeTool implements IZavorthTool {
  public readonly name = 'system_upgrade';
  public readonly description =
    'Executes governed system upgrades with pre-flight rehearsal, atomic snapshot creation, health probes, and surgical rollback.';
  public readonly category: ToolCategory = 'OS';
  public readonly dangerLevel: ToolDangerLevel = 'dangerous';
  public readonly requiresPermission = true;

  public readonly schema = z.object({
    action: z.enum(['rehearse', 'execute', 'snapshots', 'rollback']).describe('Upgrade action.'),
    targetVersion: z.string().optional().describe('Target version string (e.g. "2.1.0").'),
    dryRun: z.boolean().optional().describe('Perform dry-run rehearsal without modifying state.'),
    snapshotId: z.string().optional().describe('Snapshot ID for rollback.'),
  });

  constructor(private readonly service: SafeUpgradeService = upgradeService) {}

  public async execute(params: Record<string, unknown>): Promise<ToolExecutionResult> {
    const action = String(params.action || 'rehearse');
    const targetVersion = String(params.targetVersion || '2.1.0');

    switch (action) {
      case 'rehearse': {
        const result = this.service.rehearse({ targetVersion });
        return {
          success: result.ready,
          message: result.ready ? 'Upgrade rehearsal passed. Ready to apply.' : 'Rehearsal failed with blockers.',
          data: result,
        };
      }
      case 'execute': {
        const result = await this.service.executeUpgrade({
          targetVersion,
          dryRun: Boolean(params.dryRun),
        });
        return {
          success: result.success,
          message: result.success
            ? `Upgrade to ${targetVersion} executed successfully.`
            : `Upgrade failed: ${result.error}`,
          data: result,
        };
      }
      case 'snapshots': {
        const snapshots = this.service.listSnapshots();
        return { success: true, data: { snapshots, count: snapshots.length } };
      }
      case 'rollback': {
        if (!params.snapshotId) {
          return { success: false, error: 'snapshotId is required for rollback.' };
        }
        const success = await this.service.rollbackToSnapshot(String(params.snapshotId));
        return { success, message: `Rolled back to snapshot '${params.snapshotId}'.` };
      }
      default:
        return { success: false, error: `Unsupported action '${action}'` };
    }
  }
}

// 5. EnvironmentDiscoverTool
export class EnvironmentDiscoverTool implements IZavorthTool {
  public readonly name = 'environment_discover';
  public readonly description =
    'Probes local environment for installed runtimes, configured LLM provider keys, local model daemons (Ollama), channel bots, and vault readiness.';
  public readonly category: ToolCategory = 'OS';
  public readonly dangerLevel: ToolDangerLevel = 'safe';
  public readonly requiresPermission = false;

  public readonly schema = z.object({
    action: z.enum(['discover']).default('discover').describe('Discovery action.'),
  });

  constructor(private readonly service: EnvironmentDiscoveryService = discoveryService) {}

  public async execute(): Promise<ToolExecutionResult> {
    const report = await this.service.discover();
    return {
      success: true,
      message: `Environment readiness score: ${report.overallScore}/100. Ready for daily use: ${report.readyForDailyUse}.`,
      data: report,
    };
  }
}

// 6. ContextDiagnosticsTool
export class ContextDiagnosticsTool implements IZavorthTool {
  public readonly name = 'context_diagnostics';
  public readonly description =
    'Tracks model context window utilization pressure (nominal, moderate, high, critical), token accumulation, and provides proactive compaction guidance.';
  public readonly category: ToolCategory = 'INTERNAL';
  public readonly dangerLevel: ToolDangerLevel = 'safe';
  public readonly requiresPermission = false;

  public readonly schema = z.object({
    action: z.enum(['record_turn', 'get', 'list', 'reset']).describe('Context diagnostics action.'),
    sessionId: z.string().describe('Session identifier.'),
    inputTokens: z.number().optional().describe('Input tokens for the turn.'),
    outputTokens: z.number().optional().describe('Output tokens for the turn.'),
    modelId: z.string().optional().describe('Model identifier.'),
    maxTokens: z.number().optional().describe('Maximum context token capacity for the model.'),
  });

  constructor(private readonly service: ContextPressureTelemetryService = diagnosticsService) {}

  public async execute(params: Record<string, unknown>): Promise<ToolExecutionResult> {
    const action = String(params.action || '');
    const sessionId = String(params.sessionId || '');

    if (!sessionId && action !== 'list') {
      return { success: false, error: 'sessionId is required.' };
    }

    switch (action) {
      case 'record_turn': {
        const inputTokens = typeof params.inputTokens === 'number' ? params.inputTokens : 0;
        const outputTokens = typeof params.outputTokens === 'number' ? params.outputTokens : 0;
        const snapshot = this.service.recordTurn(sessionId, inputTokens, outputTokens, {
          modelId: typeof params.modelId === 'string' ? params.modelId : undefined,
          maxTokens: typeof params.maxTokens === 'number' ? params.maxTokens : undefined,
        });
        return {
          success: true,
          message: `Pressure: ${snapshot.pressureTier} (${Math.round(snapshot.utilizationRatio * 100)}%). Compaction recommended: ${snapshot.compactionRecommended}.`,
          data: snapshot,
        };
      }
      case 'get': {
        const snapshot = this.service.getSnapshot(sessionId);
        return { success: Boolean(snapshot), data: snapshot };
      }
      case 'list': {
        const snapshots = this.service.listSnapshots();
        return { success: true, data: { snapshots, count: snapshots.length } };
      }
      case 'reset': {
        this.service.reset(sessionId);
        return { success: true, message: `Diagnostics reset for session '${sessionId}'.` };
      }
      default:
        return { success: false, error: `Unsupported action '${action}'` };
    }
  }
}
