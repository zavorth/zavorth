/**
 * AvatarSetTool — the agent-facing write path for the assistant avatar.
 *
 * ADR-054 separates the decision from the mutation: the `avatar-studio` skill
 * understands the request, chooses a source, shows a preview and waits for an
 * explicit confirmation; only then does it call this tool. The tool itself is
 * deliberately dumb — it validates the compact avatar value and persists it
 * through the same service the UI uses, so agent, CLI and desktop share one
 * source of truth.
 *
 * The tool never generates an image. Image generation is the separate
 * `generate_image` tool, and the skill composes with it explicitly.
 */

import { z } from 'zod';
import { BaseTool } from './BaseTool.js';
import { TOOL_DECLARATIVE_METADATA_KEY, type ToolDeclarativeMetadata } from './ToolDeclarativeMetadata.js';
import {
  AssistantAvatarValidationError,
  ASSISTANT_AVATAR_FORMAT_HINT,
} from '../../avatar/AssistantAvatarValue.js';
import { FirstRunPersonalizationService } from '../../../application/services/FirstRunPersonalizationService.js';

export const avatarSetArgsSchema = z
  .object({
    action: z.enum(['apply', 'reset']),
    value: z.string().trim().min(1).max(512).optional(),
  })
  .superRefine((args, context) => {
    if (args.action === 'apply' && !args.value) {
      context.addIssue({
        code: 'custom',
        path: ['value'],
        message: 'An avatar value is required when the action is "apply".',
      });
    }
  });

export type AvatarSetArgs = z.infer<typeof avatarSetArgsSchema>;

/** The persistence seam the tool writes through. */
export interface AvatarPersistencePort {
  getAvatar(): string | null;
  setAvatar(value: string | null): { previous: string | null; current: string | null };
}

export interface AvatarSetToolOptions {
  readonly service?: AvatarPersistencePort;
  readonly projectRoot?: string;
}

export class AvatarSetTool extends BaseTool {
  public readonly name = 'avatar_set';

  public readonly description =
    'Applies or clears the assistant avatar stored in the persona identity. ' +
    'Use it only after the user has seen a preview and explicitly confirmed it. ' +
    'The value must be a compact avatar string: "emoji:<1-32 characters>", ' +
    '"preset:<lowercase preset id>" or "image:<local artifact id>". ' +
    'This tool never generates images; generate the artwork first with generate_image. ' +
    'It returns the previous value so the change can be undone.';

  public readonly metadata = {
    [TOOL_DECLARATIVE_METADATA_KEY]: {
      category: 'agent-runtime',
      requiredTrustLevel: 'workspace_write',
      tags: ['avatar', 'persona', 'identity', 'agent'],
      exposure: 'always',
    } satisfies ToolDeclarativeMetadata,
  };

  public readonly parameters = {
    type: 'object' as const,
    properties: {
      action: {
        type: 'string',
        enum: ['apply', 'reset'],
        description:
          '"apply" sets the assistant avatar to the given value; "reset" removes the stored avatar so the assistant falls back to the generic icon.',
      },
      value: {
        type: 'string',
        description:
          'The compact avatar value. Required for "apply". Formats: emoji:<1-32 characters>, preset:<lowercase preset id>, image:<local artifact id>. Remote URLs, data: URLs, file paths and secrets are rejected.',
      },
    },
    required: ['action'],
  };

  private readonly service?: AvatarPersistencePort;
  private readonly projectRoot?: string;

  constructor(options: AvatarSetToolOptions = {}) {
    super();
    this.service = options.service;
    this.projectRoot = options.projectRoot;
  }

  public async execute(args: Record<string, unknown>): Promise<string> {
    const service = this.resolveService();
    const parsed = avatarSetArgsSchema.safeParse(args);
    if (!parsed.success) {
      const detail = parsed.error.issues.map((issue) => issue.message).join('; ');
      return this.formatRejection(
        `Invalid avatar_set request: ${detail}.`,
        this.readCurrentAvatar(service),
      );
    }

    const { action, value } = parsed.data;

    try {
      if (action === 'reset') {
        const result = service.setAvatar(null);
        return this.formatReset(result.previous);
      }
      const result = service.setAvatar(value as string);
      return this.formatApply(result.previous, result.current);
    } catch (error: unknown) {
      const reason =
        error instanceof AssistantAvatarValidationError
          ? error.message
          : `The avatar could not be saved: ${error instanceof Error ? error.message : String(error)}`;
      return this.formatRejection(reason, this.readCurrentAvatar(service));
    }
  }

  private resolveService(): AvatarPersistencePort {
    if (this.service) {
      return this.service;
    }
    return this.projectRoot
      ? new FirstRunPersonalizationService({ projectRoot: this.projectRoot })
      : new FirstRunPersonalizationService();
  }

  private readCurrentAvatar(service: AvatarPersistencePort): string | null {
    try {
      return service.getAvatar();
    } catch {
      return null;
    }
  }

  private formatApply(previous: string | null, current: string | null): string {
    const lines = [
      `Avatar applied. Previous avatar: ${describe(previous)}. Current avatar: ${describe(current)}.`,
    ];
    if (previous) {
      lines.push(`To undo, call avatar_set again with action "apply" and value "${previous}".`);
    } else {
      lines.push('To undo, call avatar_set again with action "reset".');
    }
    return lines.join('\n');
  }

  private formatReset(previous: string | null): string {
    const lines = [
      `Avatar cleared. Previous avatar: ${describe(previous)}. ` +
        'Current avatar: none (the assistant falls back to the generic icon).',
    ];
    if (previous) {
      lines.push(`To undo, call avatar_set again with action "apply" and value "${previous}".`);
    } else {
      lines.push('There was no avatar to undo.');
    }
    return lines.join('\n');
  }

  private formatRejection(reason: string, current: string | null): string {
    return [
      `Avatar unchanged. ${reason}`,
      `Current avatar: ${describe(current)}.`,
      ASSISTANT_AVATAR_FORMAT_HINT,
    ].join('\n');
  }
}

function describe(value: string | null): string {
  return value ? value : 'none';
}
