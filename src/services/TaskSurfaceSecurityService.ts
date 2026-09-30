export type TaskSurfaceSecurityPolicy = {
  readonly fallbackPlatform: string;
  readonly riskyPublicPlatforms: readonly string[];
};

type TaskSurfaceSecurityInput = {
  source?: string | null;
  surfaceMetadata?: {
    platform?: string | null;
    publicServerMode?: boolean | null;
  } | null;
  composer_payload?: Record<string, unknown> | null;
};

export type TaskSurfaceSecurityPosture = {
  untrustedContent: boolean;
  requiresApproval: boolean;
  reason: string | null;
  externalLinkCount: number;
  attachmentCount: number;
};

export class TaskSurfaceSecurityService {
  private static readonly URL_PATTERN = /https?:\/\/[^\s<>()]+/gi;

  constructor(private readonly policy: TaskSurfaceSecurityPolicy) {}

  public inspect(
    input: TaskSurfaceSecurityInput,
    text: string,
  ): TaskSurfaceSecurityPosture {
    const platform = String(
      input.surfaceMetadata?.platform || input.source || this.policy.fallbackPlatform,
    ).trim().toLowerCase();
    const publicServerMode = input.surfaceMetadata?.publicServerMode === true;
    const attachments = Array.isArray(input.composer_payload?.attachments)
      ? input.composer_payload?.attachments.filter(Boolean)
      : [];
    const externalLinkCount = (String(text || '').match(TaskSurfaceSecurityService.URL_PATTERN) || []).length;
    const attachmentCount = attachments.length;

    const riskyPublicPlatform = this.policy.riskyPublicPlatforms.includes(platform);
    const platformLabel = platform.charAt(0).toUpperCase() + platform.slice(1);
    if (riskyPublicPlatform && publicServerMode && (externalLinkCount > 0 || attachmentCount > 0)) {
      const reasons: string[] = [];
      if (externalLinkCount > 0) {
        reasons.push(
          externalLinkCount === 1
            ? `External link from public ${platformLabel} requires manual approval.`
            : `${externalLinkCount} external links from public ${platformLabel} require manual approval.`,
        );
      }
      if (attachmentCount > 0) {
        reasons.push(
          attachmentCount === 1
            ? `Attachment from public ${platformLabel} requires manual approval.`
            : `${attachmentCount} attachments from public ${platformLabel} require manual approval.`,
        );
      }

      return {
        untrustedContent: true,
        requiresApproval: true,
        reason: reasons.join(' '),
        externalLinkCount,
        attachmentCount,
      };
    }

    return {
      untrustedContent: false,
      requiresApproval: false,
      reason: null,
      externalLinkCount,
      attachmentCount,
    };
  }
}
