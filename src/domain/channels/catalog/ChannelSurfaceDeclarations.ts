import type { ChannelPluginSurfaceDeclaration } from '../application/plugins/ChannelPluginContract.js';
import {
  TELEGRAM_LABEL,
  TELEGRAM_SURFACE,
} from '../infrastructure/plugins/telegram/surfaceDeclaration.js';
import {
  DISCORD_LABEL,
  DISCORD_SURFACE,
} from '../infrastructure/plugins/discord/surfaceDeclaration.js';
import {
  WHATSAPP_LABEL,
  WHATSAPP_SURFACE,
} from '../infrastructure/plugins/whatsapp/surfaceDeclaration.js';
import {
  SIGNAL_LABEL,
  SIGNAL_SURFACE,
} from '../infrastructure/plugins/signal/surfaceDeclaration.js';
import {
  IMESSAGE_LABEL,
  IMESSAGE_SURFACE,
} from '../infrastructure/plugins/imessage/surfaceDeclaration.js';
import {
  SLACK_LABEL,
  SLACK_SURFACE,
} from '../infrastructure/plugins/slack/surfaceDeclaration.js';
import {
  TEAMS_LABEL,
  TEAMS_SURFACE,
} from '../infrastructure/plugins/teams/surfaceDeclaration.js';
import {
  EMAIL_LABEL,
  EMAIL_SURFACE,
} from '../infrastructure/plugins/email/surfaceDeclaration.js';
import {
  INSTAGRAM_LABEL,
  INSTAGRAM_SURFACE,
} from '../infrastructure/plugins/instagram/surfaceDeclaration.js';

export interface ChannelSurfaceDeclarationEntry {
  readonly label: string;
  readonly declaration: ChannelPluginSurfaceDeclaration;
}

/**
 * The surface declarations of the channels the product ships as built-in
 * surfaces, aggregated from the plugin modules that own them.
 *
 * This module copies no capability value: each entry points at the plugin's
 * own declaration, so the built-in profile and the profile adopted at plugin
 * boot are the same declaration read twice, never two tables that can drift.
 * Channels whose plugin only registers at boot (A2A, Twilio, X) stay out of
 * this list on purpose — they are not built-in surfaces.
 *
 * Like `ChannelIdentifiers`, this is a runtime leaf: every declaration module
 * it references imports types only, so any layer may depend on it without
 * creating a cycle.
 */
export const CHANNEL_SURFACE_DECLARATIONS = {
  telegram: { label: TELEGRAM_LABEL, declaration: TELEGRAM_SURFACE },
  discord: { label: DISCORD_LABEL, declaration: DISCORD_SURFACE },
  whatsapp: { label: WHATSAPP_LABEL, declaration: WHATSAPP_SURFACE },
  signal: { label: SIGNAL_LABEL, declaration: SIGNAL_SURFACE },
  imessage: { label: IMESSAGE_LABEL, declaration: IMESSAGE_SURFACE },
  slack: { label: SLACK_LABEL, declaration: SLACK_SURFACE },
  teams: { label: TEAMS_LABEL, declaration: TEAMS_SURFACE },
  email: { label: EMAIL_LABEL, declaration: EMAIL_SURFACE },
  instagram: { label: INSTAGRAM_LABEL, declaration: INSTAGRAM_SURFACE },
} as const satisfies Record<string, ChannelSurfaceDeclarationEntry>;
