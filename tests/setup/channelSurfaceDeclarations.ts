/**
 * Test bootstrap: channels declare their own surfaces.
 *
 * Production boots through loadChannelGatewayModules(), which scans the plugin
 * folders, imports each register module, and adopts the declared surface. This
 * harness runs the declaration half only: it registers the same declarations
 * through the same mapping function, without booting transport gateways (which
 * would make every test file pay for Telegram/Discord/etc. imports).
 *
 * No fixture data lives here — each declaration is owned by its channel.
 */

import { registerSurfaceProfile } from '../../src/domain/surface/application/surface-affordance/index.js';
import { toSurfaceProfileRegistration } from '../../src/domain/channels/application/plugins/ChannelSurfaceProfileRegistration.js';
import type { ChannelPluginSurfaceDeclaration } from '../../src/domain/channels/application/plugins/ChannelPluginContract.js';
import { TELEGRAM_SURFACE } from '../../src/domain/channels/infrastructure/plugins/telegram/surfaceDeclaration.js';
import { DISCORD_SURFACE } from '../../src/domain/channels/infrastructure/plugins/discord/surfaceDeclaration.js';
import { WHATSAPP_SURFACE } from '../../src/domain/channels/infrastructure/plugins/whatsapp/surfaceDeclaration.js';
import { SIGNAL_SURFACE } from '../../src/domain/channels/infrastructure/plugins/signal/surfaceDeclaration.js';
import { IMESSAGE_SURFACE } from '../../src/domain/channels/infrastructure/plugins/imessage/surfaceDeclaration.js';
import { SLACK_SURFACE } from '../../src/domain/channels/infrastructure/plugins/slack/surfaceDeclaration.js';
import { TEAMS_SURFACE } from '../../src/domain/channels/infrastructure/plugins/teams/surfaceDeclaration.js';
import { EMAIL_SURFACE } from '../../src/domain/channels/infrastructure/plugins/email/surfaceDeclaration.js';
import { INSTAGRAM_SURFACE } from '../../src/domain/channels/infrastructure/plugins/instagram/surfaceDeclaration.js';

const DECLARATIONS: ReadonlyArray<readonly [string, string, ChannelPluginSurfaceDeclaration]> = [
  ['telegram', 'Telegram', TELEGRAM_SURFACE],
  ['discord', 'Discord', DISCORD_SURFACE],
  ['whatsapp', 'WhatsApp', WHATSAPP_SURFACE],
  ['signal', 'Signal', SIGNAL_SURFACE],
  ['imessage', 'iMessage', IMESSAGE_SURFACE],
  ['slack', 'Slack', SLACK_SURFACE],
  ['teams', 'Microsoft Teams', TEAMS_SURFACE],
  ['email', 'Email', EMAIL_SURFACE],
  ['instagram', 'Instagram', INSTAGRAM_SURFACE],
];

for (const [channelId, label, declaration] of DECLARATIONS) {
  registerSurfaceProfile(toSurfaceProfileRegistration(channelId, label, declaration));
}
