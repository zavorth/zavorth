/**
 * Test bootstrap: channels declare their own surfaces.
 *
 * Production boots through loadChannelGatewayModules(), which scans the plugin
 * folders, imports each register module, and adopts the declared surface. This
 * harness runs the declaration half only: it registers the same declarations
 * through the same mapping function, without booting transport gateways (which
 * would make every test file pay for Telegram/Discord/etc. imports).
 *
 * No fixture data lives here — each declaration (and its display label) is
 * owned by its channel.
 */

import { registerSurfaceProfile } from '../../src/domain/surface/application/surface-affordance/index.js';
import { toSurfaceProfileRegistration } from '../../src/domain/channels/application/plugins/ChannelSurfaceProfileRegistration.js';
import type { ChannelPluginSurfaceDeclaration } from '../../src/domain/channels/application/plugins/ChannelPluginContract.js';
import { TELEGRAM_LABEL, TELEGRAM_SURFACE } from '../../src/domain/channels/infrastructure/plugins/telegram/surfaceDeclaration.js';
import { DISCORD_LABEL, DISCORD_SURFACE } from '../../src/domain/channels/infrastructure/plugins/discord/surfaceDeclaration.js';
import { WHATSAPP_LABEL, WHATSAPP_SURFACE } from '../../src/domain/channels/infrastructure/plugins/whatsapp/surfaceDeclaration.js';
import { SIGNAL_LABEL, SIGNAL_SURFACE } from '../../src/domain/channels/infrastructure/plugins/signal/surfaceDeclaration.js';
import { IMESSAGE_LABEL, IMESSAGE_SURFACE } from '../../src/domain/channels/infrastructure/plugins/imessage/surfaceDeclaration.js';
import { SLACK_LABEL, SLACK_SURFACE } from '../../src/domain/channels/infrastructure/plugins/slack/surfaceDeclaration.js';
import { TEAMS_LABEL, TEAMS_SURFACE } from '../../src/domain/channels/infrastructure/plugins/teams/surfaceDeclaration.js';
import { EMAIL_LABEL, EMAIL_SURFACE } from '../../src/domain/channels/infrastructure/plugins/email/surfaceDeclaration.js';
import { INSTAGRAM_LABEL, INSTAGRAM_SURFACE } from '../../src/domain/channels/infrastructure/plugins/instagram/surfaceDeclaration.js';

const DECLARATIONS: ReadonlyArray<readonly [string, string, ChannelPluginSurfaceDeclaration]> = [
  ['telegram', TELEGRAM_LABEL, TELEGRAM_SURFACE],
  ['discord', DISCORD_LABEL, DISCORD_SURFACE],
  ['whatsapp', WHATSAPP_LABEL, WHATSAPP_SURFACE],
  ['signal', SIGNAL_LABEL, SIGNAL_SURFACE],
  ['imessage', IMESSAGE_LABEL, IMESSAGE_SURFACE],
  ['slack', SLACK_LABEL, SLACK_SURFACE],
  ['teams', TEAMS_LABEL, TEAMS_SURFACE],
  ['email', EMAIL_LABEL, EMAIL_SURFACE],
  ['instagram', INSTAGRAM_LABEL, INSTAGRAM_SURFACE],
];

for (const [channelId, label, declaration] of DECLARATIONS) {
  registerSurfaceProfile(toSurfaceProfileRegistration(channelId, label, declaration));
}
