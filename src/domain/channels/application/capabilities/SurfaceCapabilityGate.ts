import type { ChannelFeatureSet } from '../../../../contracts/ChannelMeshContract.js';
import { resolveChannelSurfaceOps } from '../surface-ports/ChannelSurfaceOpsResolver.js';
import type { ChannelApprovalMessageKey } from '../../../../contracts/runtime/ChannelsRuntimePort.js';
import { formatChannelApprovalStringViaPort } from '../../../../contracts/runtime/ChannelsRuntimePort.js';
import {
  ChannelCapabilityEvidenceStore,
  type ChannelCapabilityEvidenceSource,
} from '../../../../domain/channels/application/capabilities/ChannelCapabilityEvidenceStore.js';

/**
 * Presentation contract enforced from declared capabilities: surfaces either
 * render interactive cards natively, fall back to the numbered-text approval
 * presenter, or must not receive approval prompts at all (for example a
 * channel whose feature set declares approvals:false).
 */
export type SurfaceApprovalPresentationMode = 'interactive-cards' | 'numbered-text' | 'none';

export type SurfaceApprovalPresentation = {
  platform: string;
  chatId?: string | null;
  mode: SurfaceApprovalPresentationMode;
  supportsInlineButtons: boolean;
  supportsSlashCommands: boolean;
  supportsFreeText: boolean;
  supportsReactions?: boolean;
  evidenceSource?: ChannelCapabilityEvidenceSource;
  maxButtons: number;
};

export type SurfaceCapabilityInput = {
  platform: string;
  chatId?: string | null;
  features?: Partial<ChannelFeatureSet> | null;
  evidenceStore?: ChannelCapabilityEvidenceStore | null;
};

export type SurfaceCapabilityContext = {
  platform: string;
  chatId: string | null;
  supportsInlineButtons: boolean;
  supportsSlashCommands: boolean;
  supportsFreeText: boolean;
  supportsReactions: boolean;
  supportsProgressLiveEdit: boolean;
  supportsVoiceReply: boolean;
  supportsUrlButton: boolean;
  supportsSelectMenu?: boolean;
  evidenceSource: ChannelCapabilityEvidenceSource;
  hints: string[];
};

export type ApprovalMenuEntry = {
  label: string;
  risk: string;
  ref: string;
};

export type ApprovalDecisionReceiptParts = {
  action: 'approve' | 'deny';
  ref: string;
  choice?: string | null;
  found: boolean;
};

const NUMBERED_TEXT_HINT_KEY: ChannelApprovalMessageKey = 'prompt.hint';

function disabledPresentation(platform: string, chatId?: string | null): SurfaceApprovalPresentation {
  return {
    platform,
    chatId: chatId ?? null,
    mode: 'none',
    supportsInlineButtons: false,
    supportsSlashCommands: false,
    supportsFreeText: false,
    supportsReactions: false,
    evidenceSource: 'declared',
    maxButtons: 0,
  };
}

export function resolveSurfaceCapabilityPresentation(input: SurfaceCapabilityInput): SurfaceApprovalPresentation {
  const platform = String(input.platform || '').trim();
  const chatId = input.chatId ? String(input.chatId).trim() : null;
  const features = input.features ?? null;

  // Enforcement: a channel that declares approvals:false never receives prompts.
  if (features && features.approvals === false) {
    return disabledPresentation(platform, chatId);
  }

  const ops = resolveChannelSurfaceOps();
  const profile = ops.resolveProfileForChannel(platform);
  const inlineButtonState = ops.getAffordanceLimits(profile, 'inline_buttons');
  const store = input.evidenceStore ?? ChannelCapabilityEvidenceStore.getInstance();

  const buttonAffordance = store.resolveAffordance(platform, 'inline_buttons', chatId);
  const buttonRowsAffordance = store.resolveAffordance(platform, 'button_rows', chatId);
  const slashAffordance = store.resolveAffordance(platform, 'slash_commands', chatId);
  const textAffordance = store.resolveAffordance(platform, 'text', chatId);
  const reactionsAffordance = store.resolveAffordance(platform, 'reactions', chatId);

  const supportsInlineButtons = buttonAffordance.available || buttonRowsAffordance.available;
  const supportsSlashCommands = slashAffordance.available;
  // Surfaces that declared nothing at all (confidence 0 = nobody adopted this
  // platform) degrade to the universal baseline: numbered text. Absence of a
  // declaration is never a claim of extra affordances, but it also must not
  // swallow an approval prompt entirely — text is what every message channel
  // can render.
  const undeclaredSurface = textAffordance.confidence === 0 && buttonAffordance.confidence === 0;
  const supportsFreeText = textAffordance.available || undeclaredSurface;
  const supportsReactions = reactionsAffordance.available;

  const mode: SurfaceApprovalPresentationMode = supportsInlineButtons
    ? 'interactive-cards'
    : supportsSlashCommands || supportsFreeText
      ? 'numbered-text'
      : 'none';

  return {
    platform,
    chatId,
    mode,
    supportsInlineButtons,
    supportsSlashCommands,
    supportsFreeText,
    supportsReactions,
    evidenceSource: buttonAffordance.source,
    maxButtons: inlineButtonState?.maxTotal ?? profile.limits.maxButtons,
  };
}

export function resolveSurfaceCapabilityContext(input: {
  channel: string;
  chatId?: string | null;
  evidenceStore?: ChannelCapabilityEvidenceStore | null;
}): SurfaceCapabilityContext {
  const channel = String(input.channel || '').trim().toLowerCase();
  const chat = input.chatId ? String(input.chatId).trim() : null;
  const store = input.evidenceStore ?? ChannelCapabilityEvidenceStore.getInstance();

  const buttonAffordance = store.resolveAffordance(channel, 'inline_buttons', chat);
  const buttonRowsAffordance = store.resolveAffordance(channel, 'button_rows', chat);
  const slashAffordance = store.resolveAffordance(channel, 'slash_commands', chat);
  const textAffordance = store.resolveAffordance(channel, 'text', chat);
  const reactionsAffordance = store.resolveAffordance(channel, 'reactions', chat);
  const liveEditAffordance = store.resolveAffordance(channel, 'progress_live_edit', chat);
  const voiceAffordance = store.resolveAffordance(channel, 'voice_reply', chat);
  const urlButtonAffordance = store.resolveAffordance(channel, 'url_button', chat);
  const selectMenuAffordance = store.resolveAffordance(channel, 'select_menu', chat);

  const hints = store.getNextTurnHints(channel, chat);

  return {
    platform: channel,
    chatId: chat,
    supportsInlineButtons: buttonAffordance.available || buttonRowsAffordance.available,
    supportsSlashCommands: slashAffordance.available,
    supportsFreeText: textAffordance.available,
    supportsReactions: reactionsAffordance.available,
    supportsProgressLiveEdit: liveEditAffordance.available,
    supportsVoiceReply: voiceAffordance.available,
    supportsUrlButton: urlButtonAffordance.available,
    supportsSelectMenu: selectMenuAffordance.available,
    evidenceSource: reactionsAffordance.source,
    hints,
  };
}

/**
 * Renders the text fallback presenter for pending approvals. Surfaces whose
 * resolved mode is 'none' must not receive prompts, so the render returns
 * null and callers skip the guidance block entirely. Native card surfaces
 * still receive the numbered text as the transport-level fallback.
 */
export function renderApprovalPromptForSurface(
  presentation: SurfaceApprovalPresentation | null,
  entries: ApprovalMenuEntry[],
  preferredLanguageCode?: string | null,
): string | null {
  if (!presentation || presentation.mode === 'none' || entries.length === 0) {
    return null;
  }
  const multiple = entries.length > 1;
  const lines = entries.map((entry, index) => {
    const ordinalPrefix = multiple ? `${index + 1}. ` : '';
    return formatChannelApprovalStringViaPort(
      'prompt.entry',
      {
        ordinal: ordinalPrefix,
        risk: entry.risk,
        label: entry.label,
        ref: entry.ref,
      },
      preferredLanguageCode,
    );
  });
  lines.push(formatChannelApprovalStringViaPort(NUMBERED_TEXT_HINT_KEY, {}, preferredLanguageCode));
  return lines.join('\n');
}

/**
 * Whether a surface can update an approval card it already sent. Only native
 * interactive-card surfaces own editable messages; numbered-text fallback
 * surfaces receive follow-up receipts instead of in-place edits.
 */
export function supportsSurfacePromptCardEdits(input: SurfaceCapabilityInput): boolean {
  return resolveSurfaceCapabilityPresentation(input).mode === 'interactive-cards';
}

export function renderApprovalDecisionReceiptForSurface(
  presentation: SurfaceApprovalPresentation | null,
  parts: ApprovalDecisionReceiptParts,
  preferredLanguageCode?: string | null,
): string | null {
  if (!presentation || presentation.mode === 'none') {
    return null;
  }
  if (!parts.found) {
    return formatChannelApprovalStringViaPort('receipt.notFound', { ref: parts.ref }, preferredLanguageCode);
  }
  if (parts.action === 'deny') {
    return formatChannelApprovalStringViaPort('receipt.denied', { ref: parts.ref }, preferredLanguageCode);
  }
  return formatChannelApprovalStringViaPort(
    'receipt.approved',
    {
      ref: parts.ref,
      choice: String(parts.choice || 'once'),
    },
    preferredLanguageCode,
  );
}
