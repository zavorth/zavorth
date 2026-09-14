/**
 * Surface-agnostic approval prompt: once | session | always | deny.
 * Surfaces that support clickable controls get native buttons via SurfaceResponse renderers.
 * Chat/CLI get the same actions as slash commands in the text body.
 *
 * F2: semantic card + ProjectionPolicy projection while keeping callback formats stable.
 */

import {
  SURFACE_RESPONSE_CONTRACT_VERSION,
  type SurfaceResponse,
  type SurfaceResponseAction,
  type SurfaceRenderTarget,
} from '../../domain/surface/application/surface-response/SurfaceResponseContract.js';
import { renderSurfaceResponseForTarget } from '../../domain/surface/application/surface-response/SurfaceResponseRenderers.js';
import {
  resolveSurfaceProfileForChannel,
  type SurfaceProfile,
} from '../../domain/surface/application/surface-affordance/index.js';
import {
  SEMANTIC_CARD_CONTRACT_VERSION,
  projectSemanticCard,
  type ProjectedSurfaceMessage,
  type SemanticCard,
} from '../../domain/surface/application/surface-projection/index.js';
import {
  AGENT_PERMISSION_CHOICES,
  type AgentPermissionChoice,
} from '../../contracts/permission/AgentPermissionContract.js';
import {
  formatChannelApprovalString,
  type ChannelApprovalMessageKey,
} from '../localization/channelApprovalStrings.js';

export type AgentPermissionApprovalPromptInput = {
  approvalId: string;
  title?: string | null;
  summary?: string | null;
  riskLabel?: string | null;
  /** Prefer short ids if needed; callback stays under Telegram 64-byte limit. */
  callbackPrefix?: string;
  locale?: string | null;
};

function getChoiceLabel(choice: AgentPermissionChoice, locale?: string | null): string {
  const choiceKey = `choices.${choice}` as ChannelApprovalMessageKey;
  const label = formatChannelApprovalString(choiceKey, {}, locale);
  return label !== choiceKey ? label : choice;
}

function getChoiceDescription(choice: AgentPermissionChoice, locale?: string | null): string {
  const descKey = `choices.descriptions.${choice}` as ChannelApprovalMessageKey;
  const desc = formatChannelApprovalString(descKey, {}, locale);
  return desc !== descKey ? desc : '';
}

const CHOICE_STYLES: Record<

  AgentPermissionChoice,
  SurfaceResponseAction['style']
> = {
  once: 'success',
  session: 'primary',
  always: 'secondary',
  deny: 'danger',
};

/** Map SurfaceRenderTarget → channel id for profile resolution. */
export function mapSurfaceTargetToChannel(target: SurfaceRenderTarget | string): string {
  const t = String(target || '').trim().toLowerCase();
  switch (t) {
    case 'telegram':
    case 'discord':
    case 'cli':
    case 'plain':
    case 'web':
    case 'slack':
    case 'signal':
    case 'whatsapp':
    case 'instagram':
    case 'imessage':
    case 'teams':
    case 'email':
    case 'desktop':
      return t;
    case 'terminal':
      return 'cli';
    default:
      return t || 'plain';
  }
}

/** callback_data safe for Telegram (≤64 bytes with uuid). */
export function buildAgentPermissionCallbackData(
  choice: AgentPermissionChoice,
  approvalId: string,
  prefix = 'task',
): string {
  const id = String(approvalId || '').trim().slice(0, 48);
  // task:once:<id> | task:session:<id> | task:always:<id> | task:deny:<id>
  return `${prefix}:${choice}:${id}`.slice(0, 64);
}

export function buildAgentPermissionSlashHints(approvalId: string): string[] {
  const id = String(approvalId || '').trim();
  return [
    `/approve ${id} once`,
    `/approve ${id} session`,
    `/approve ${id} always`,
    `/reject ${id}`,
  ];
}

export function buildAgentPermissionActions(
  approvalId: string,
  prefix = 'task',
  locale?: string | null,
): SurfaceResponseAction[] {
  return AGENT_PERMISSION_CHOICES.map((choice) => {
    const desc = getChoiceDescription(choice, locale);
    return {
      id: `agent-perm-${choice}`,
      label: getChoiceLabel(choice, locale),
      kind: 'callback' as const,
      style: CHOICE_STYLES[choice],
      callbackData: buildAgentPermissionCallbackData(choice, approvalId, prefix),
      command: choice === 'deny' ? `/reject ${approvalId}` : `/approve ${approvalId} ${choice}`,
      description: desc || null,
    };
  });
}

/**
 * Semantic card for agent permission approval (F2).
 * choice_group with once / session / always / deny — same callbacks as legacy actions.
 */
export function buildAgentPermissionSemanticCard(
  input: AgentPermissionApprovalPromptInput,
): SemanticCard {
  const approvalId = String(input.approvalId || '').trim();
  const locale = input.locale;
  const header = formatChannelApprovalString('choices.header', {}, locale);
  const title = String(input.title || '').trim() || header;
  const summary = String(input.summary || '').trim();
  const risk = String(input.riskLabel || '').trim();
  const prefix = String(input.callbackPrefix || 'task').trim() || 'task';
  const slash = buildAgentPermissionSlashHints(approvalId);

  const onceLabel = getChoiceLabel('once', locale);
  const onceDesc = getChoiceDescription('once', locale);
  const sessionLabel = getChoiceLabel('session', locale);
  const sessionDesc = getChoiceDescription('session', locale);
  const alwaysLabel = getChoiceLabel('always', locale);
  const alwaysDesc = getChoiceDescription('always', locale);
  const denyLabel = getChoiceLabel('deny', locale);
  const denyDesc = getChoiceDescription('deny', locale);

  const bodyLines = [
    risk ? `Risk: ${risk}` : null,
    header,
    `• ${onceLabel} — ${onceDesc}`,
    `• ${sessionLabel} — ${sessionDesc}`,
    `• ${alwaysLabel} — ${alwaysDesc}`,
    `• ${denyLabel} — ${denyDesc}`,
  ].filter(Boolean);

  return {
    version: SEMANTIC_CARD_CONTRACT_VERSION,
    id: `agent-perm-approval:${approvalId}`,
    intent: 'approval',
    title,
    summary: summary || null,
    tone: risk && /high|danger|critical/i.test(risk) ? 'warning' : 'info',
    bodyText: bodyLines.join('\n'),
    controls: [
      {
        kind: 'choice_group',
        id: 'agent-permission-choices',
        purpose: 'approval',
        required: true,
        options: AGENT_PERMISSION_CHOICES.map((choice) => {
          const desc = getChoiceDescription(choice, locale);
          return {
            id: `agent-perm-${choice}`,
            label: getChoiceLabel(choice, locale),
            style: CHOICE_STYLES[choice],
            callbackData: buildAgentPermissionCallbackData(choice, approvalId, prefix),
            command:
              choice === 'deny' ? `/reject ${approvalId}` : `/approve ${approvalId} ${choice}`,
            description: desc || null,
          };
        }),
      },
      {
        kind: 'command_hint',
        id: 'agent-permission-slash-hints',
        commands: slash,
      },
    ],
    metadata: {
      approvalId,
      permissionChoices: [...AGENT_PERMISSION_CHOICES],
      surfaceAgnostic: true,
      callbackPrefix: prefix,
      locale: locale ?? null,
    },
  };
}

/**
 * Build SurfaceResponse for approval. When profile is known, attaches
 * metadata.semanticCard + metadata.projection from projectSemanticCard.
 * Backward compatible: same action ids/callbacks/commands as before.
 */
export function buildAgentPermissionApprovalResponse(
  input: AgentPermissionApprovalPromptInput,
  profile?: SurfaceProfile | null,
): SurfaceResponse {
  const approvalId = String(input.approvalId || '').trim();
  const locale = input.locale;
  const semanticCard = buildAgentPermissionSemanticCard(input);
  const prefix = String(input.callbackPrefix || 'task').trim() || 'task';
  const headerText = formatChannelApprovalString('choices.header', {}, locale);
  const hintText = formatChannelApprovalString('prompt.hint', {}, locale);

  const onceLabel = getChoiceLabel('once', locale);
  const onceDesc = getChoiceDescription('once', locale);
  const sessionLabel = getChoiceLabel('session', locale);
  const sessionDesc = getChoiceDescription('session', locale);
  const alwaysLabel = getChoiceLabel('always', locale);
  const alwaysDesc = getChoiceDescription('always', locale);
  const denyLabel = getChoiceLabel('deny', locale);
  const denyDesc = getChoiceDescription('deny', locale);

  const bodyLines = [
    input.riskLabel ? `Risk: ${input.riskLabel}` : null,
    headerText,
    `• ${onceLabel} — ${onceDesc}`,
    `• ${sessionLabel} — ${sessionDesc}`,
    `• ${alwaysLabel} — ${alwaysDesc}`,
    `• ${denyLabel} — ${denyDesc}`,
  ].filter(Boolean);

  if (profile) {
    const projected = projectSemanticCard(semanticCard, profile);
    // Ensure slash hints still appear when native buttons are used (legacy text parity).
    const slash = buildAgentPermissionSlashHints(approvalId);
    const legacyBody = [
      ...bodyLines,
      '',
      hintText,
      ...slash.map((line) => `  ${line}`),
    ]
      .filter((line) => line !== null)
      .join('\n');

    const actions = projected.actions.length
      ? projected.actions.map((a) => ({
          id: a.id,
          label: a.label,
          kind: a.kind,
          style: a.style as SurfaceResponseAction['style'],
          command: a.command ?? null,
          callbackData: a.callbackData ?? null,
          href: a.href ?? null,
          description: a.description ?? null,
        }))
      : buildAgentPermissionActions(approvalId, prefix, locale);

    return {
      version: SURFACE_RESPONSE_CONTRACT_VERSION,
      id: semanticCard.id,
      intent: 'approval',
      title: semanticCard.title,
      summary: semanticCard.summary ?? null,
      tone: semanticCard.tone || 'info',
      blocks: [
        {
          kind: 'text',
          text: legacyBody,
        },
        {
          kind: 'actions',
          title: 'Permission',
          actions,
        },
      ],
      actions,
      metadata: {
        approvalId,
        permissionChoices: [...AGENT_PERMISSION_CHOICES],
        surfaceAgnostic: true,
        semanticCard,
        projection: projected.projection,
        profileId: projected.profileId,
        usedNativeButtons: projected.usedNativeButtons,
        projectionMode: projected.mode,
        locale: locale ?? null,
      },
    };
  }

  // Legacy path (no profile): identical structure to pre-F2 builder.
  const title = String(input.title || '').trim() || headerText;
  const summary = String(input.summary || '').trim();
  const actions = buildAgentPermissionActions(approvalId, prefix, locale);
  const slash = buildAgentPermissionSlashHints(approvalId);

  return {
    version: SURFACE_RESPONSE_CONTRACT_VERSION,
    id: `agent-perm-approval:${approvalId}`,
    intent: 'approval',
    title,
    summary: summary || null,
    tone: input.riskLabel && /high|danger|critical/i.test(input.riskLabel) ? 'warning' : 'info',
    blocks: [
      {
        kind: 'text',
        text: [
          ...bodyLines,
          '',
          hintText,
          ...slash.map((line) => `  ${line}`),
        ]
          .filter(Boolean)
          .join('\n'),
      },
      {
        kind: 'actions',
        title: 'Permission',
        actions,
      },
    ],
    actions,
    metadata: {
      approvalId,
      permissionChoices: [...AGENT_PERMISSION_CHOICES],
      surfaceAgnostic: true,
      semanticCard,
      locale: locale ?? null,
    },
  };
}


/**
 * Project + build using an explicit SurfaceProfile.
 */
export function renderAgentPermissionApprovalForProfile(
  profile: SurfaceProfile,
  input: AgentPermissionApprovalPromptInput,
): {
  response: SurfaceResponse;
  projected: ProjectedSurfaceMessage;
  rendered: ReturnType<typeof renderSurfaceResponseForTarget>;
} {
  const semanticCard = buildAgentPermissionSemanticCard(input);
  const projected = projectSemanticCard(semanticCard, profile);
  const response = buildAgentPermissionApprovalResponse(input, profile);
  const target = mapProfileToRenderTarget(profile);
  const rendered = renderSurfaceResponseForTarget(target, response, { maxActionsPerRow: 2 });
  return { response, projected, rendered };
}

/**
 * Render for a concrete surface. Telegram/Discord get native buttons;
 * CLI/plain get text action list.
 */
export function renderAgentPermissionApprovalForSurface(
  target: SurfaceRenderTarget,
  input: AgentPermissionApprovalPromptInput,
) {
  const channel = mapSurfaceTargetToChannel(target);
  const profile = resolveSurfaceProfileForChannel(channel);
  const response = buildAgentPermissionApprovalResponse(input, profile);
  return {
    response,
    projected: projectSemanticCard(buildAgentPermissionSemanticCard(input), profile),
    rendered: renderSurfaceResponseForTarget(target, response, { maxActionsPerRow: 2 }),
  };
}

function mapProfileToRenderTarget(profile: SurfaceProfile): SurfaceRenderTarget {
  if (profile.renderTarget) {
    return profile.renderTarget;
  }
  const channel = String(profile.channel || profile.id || 'plain').toLowerCase();
  const known: SurfaceRenderTarget[] = [
    'plain',
    'cli',
    'telegram',
    'discord',
    'slack',
    'whatsapp',
    'instagram',
    'teams',
    'email',
    'signal',
    'imessage',
    'web',
  ];
  if ((known as string[]).includes(channel)) {
    return channel as SurfaceRenderTarget;
  }
  return 'plain';
}

export function parseAgentPermissionTaskCallback(
  data: string,
): { choice: AgentPermissionChoice; taskId: string } | null {
  const raw = String(data || '').trim();
  // task:once|session|always|deny:<id>
  // also accept legacy task:approve|reject:<id>
  const modern = /^task:(once|session|always|deny):([^:\s]{1,160})$/i.exec(raw);
  if (modern) {
    return {
      choice: modern[1].toLowerCase() as AgentPermissionChoice,
      taskId: modern[2],
    };
  }
  const legacy = /^task:(approve|reject):([^:\s]{1,160})$/i.exec(raw);
  if (legacy) {
    return {
      choice: legacy[1].toLowerCase() === 'reject' ? 'deny' : 'once',
      taskId: legacy[2],
    };
  }
  return null;
}
