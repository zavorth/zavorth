/**
 * Test bootstrap for registry-backed factory tests (P8/S2).
 *
 * The ChannelGatewayFactory holds ZERO channel-class imports: every gateway
 * resolves through the unified channel plugin registry, which production
 * populates with the scan loader (loadChannelGatewayModules). These tests
 * populate it the same way, statically, so the TS transformer handles every
 * module deterministically (no dynamic import).
 *
 * Importing this module registers ALL channel plugins (9 channel packages +
 * the 20-channel simple family) exactly as the production bootstrap does.
 */

import '../../../../../../src/domain/channels/infrastructure/plugins/discord/registerChannelGateway.js';
import '../../../../../../src/domain/channels/infrastructure/plugins/email/registerChannelGateway.js';
import '../../../../../../src/domain/channels/infrastructure/plugins/imessage/registerChannelGateway.js';
import '../../../../../../src/domain/channels/infrastructure/plugins/instagram/registerChannelGateway.js';
import '../../../../../../src/domain/channels/infrastructure/plugins/signal/registerChannelGateway.js';
import '../../../../../../src/domain/channels/infrastructure/plugins/slack/registerChannelGateway.js';
import '../../../../../../src/domain/channels/infrastructure/plugins/teams/registerChannelGateway.js';
import '../../../../../../src/domain/channels/infrastructure/plugins/telegram/registerChannelGateway.js';
import '../../../../../../src/domain/channels/infrastructure/plugins/whatsapp/registerChannelGateway.js';
import '../../../../../../src/domain/channels/infrastructure/plugins/simple/registerChannelGateways.js';
