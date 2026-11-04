import { BaseTool } from './BaseTool.js';
import type { ToolDefinition } from '../../../domain/providers/domain/ports/ILanguageModelProvider.js';
import {
  CanvasShareLinkService,
  getDefaultCanvasShareLinkService,
} from '../../surface/design/CanvasShareLinkService.js';
import type { CanvasSharePermission } from '../../../contracts/design/CanvasShareLinkContract.js';

export class DesignShareTool extends BaseTool {
  public readonly name = 'zavorth_design_share';

  public readonly description =
    'Creates, inspects, lists, and revokes secure, egress-locked shareable preview links with permission tiers (view / comment) for Zavorth Studio prototypes.';

  public readonly parameters: ToolDefinition['parameters'] = {
    type: 'object',
    properties: {
      action: {
        type: 'string',
        enum: ['create', 'get', 'revoke', 'list'],
        description: 'Operation: "create" (generate new share link), "get" (inspect link), "revoke" (cancel link), or "list" (show active links).',
      },
      session_id: {
        type: 'string',
        description: 'Target canvas session ID.',
      },
      attempt_id: {
        type: 'string',
        description: 'Target attempt ID (defaults to active attempt).',
      },
      variant_id: {
        type: 'string',
        description: 'Target variant ID under the session.',
      },
      permission: {
        type: 'string',
        enum: ['view', 'comment'],
        description: 'Permission tier granted to the shareable URL: "view" (read-only) or "comment" (view and leave anchored comments).',
      },
      token: {
        type: 'string',
        description: 'Share token (required for get/revoke).',
      },
      ttl_minutes: {
        type: 'number',
        description: 'Expiration TTL in minutes (default: 30 minutes).',
      },
    },
    required: ['action'],
  };

  private readonly service: CanvasShareLinkService;

  public constructor(options?: { service?: CanvasShareLinkService }) {
    super();
    this.service = options?.service || getDefaultCanvasShareLinkService();
  }

  public async execute(args: Record<string, unknown>): Promise<string> {
    const action = typeof args.action === 'string' ? args.action.trim() : 'create';
    const sessionId = typeof args.session_id === 'string' ? args.session_id.trim() : '';

    if (action === 'create') {
      if (!sessionId) {
        throw new Error('Field "session_id" is required to create a share link.');
      }
      const attemptId = typeof args.attempt_id === 'string' ? args.attempt_id.trim() : undefined;
      const variantId = typeof args.variant_id === 'string' ? args.variant_id.trim() : undefined;
      const permission = (args.permission === 'comment' ? 'comment' : 'view') as CanvasSharePermission;
      const ttlMinutes = typeof args.ttl_minutes === 'number' && args.ttl_minutes > 0 ? args.ttl_minutes : 30;

      const link = await this.service.createShareLink({
        sessionId,
        attemptId,
        variantId,
        permission,
        ttlMs: ttlMinutes * 60 * 1000,
        createdBy: 'user',
      });

      return [
        `### Zavorth Studio — Shareable Prototype Link Created`,
        `- **Share URL**: [${link.shareableUrl}](${link.shareableUrl})`,
        `- **Session ID**: \`${sessionId}\``,
        `- **Attempt**: \`${link.attemptId}\``,
        `- **Permission Tier**: \`${link.permission}\` (${link.permission === 'comment' ? 'View and inline comments permitted' : 'Read-only view only; tool runtime locked'})`,
        `- **Expires**: ${link.expiresAt} (${ttlMinutes} min)`,
        `- **Security Posture**: Egress guard active, local CSP enforced, no host mutation access.`,
      ].join('\n');
    }

    if (action === 'get') {
      const token = typeof args.token === 'string' ? args.token.trim() : '';
      if (!token) throw new Error('Field "token" is required for get.');

      const link = this.service.getShareLink(token);
      if (!link) {
        return `### Zavorth Studio — Share Link Not Found\n- Token: \`${token}\` (expired or revoked).`;
      }

      return [
        `### Zavorth Studio — Share Link Details`,
        `- **Token**: \`${link.token}\``,
        `- **URL**: ${link.shareableUrl}`,
        `- **Permission**: \`${link.permission}\``,
        `- **Session**: \`${link.sessionId}\``,
        `- **Access Count**: ${link.accessCount}`,
        `- **Expires**: ${link.expiresAt}`,
        `- **Status**: ${link.revoked ? 'Revoked' : 'Active'}`,
      ].join('\n');
    }

    if (action === 'revoke') {
      const token = typeof args.token === 'string' ? args.token.trim() : '';
      if (!token) throw new Error('Field "token" is required for revoke.');

      const revoked = this.service.revokeShareLink(token);
      return revoked
        ? `### Zavorth Studio — Share Link Revoked\n- Token \`${token}\` was successfully revoked.`
        : `### Zavorth Studio — Share Link Revocation Failed\n- Token \`${token}\` was not found or already revoked.`;
    }

    if (action === 'list') {
      const links = this.service.listShareLinks(sessionId || undefined);
      if (links.length === 0) {
        return `### Zavorth Studio — Active Share Links\n- No share links found${sessionId ? ` for session \`${sessionId}\`` : ''}.`;
      }

      const rows = links.map(
        (l) => `| \`${l.token.slice(0, 12)}...\` | \`${l.permission}\` | ${l.revoked ? 'Revoked' : 'Active'} | Hits: ${l.accessCount} | Expires: ${l.expiresAt.slice(11, 19)} |`,
      );

      return [
        `### Zavorth Studio — Active Share Links (${links.length})`,
        `| Token | Permission | Status | Access | Expiry |`,
        `|---|---|---|---|---|`,
        ...rows,
      ].join('\n');
    }

    throw new Error(`Unsupported action "${action}" for zavorth_design_share.`);
  }
}
