/**
 * Test bootstrap for registry-backed factory tests (P8/S4).
 *
 * The ChannelGatewayFactory holds ZERO channel-class imports: every gateway
 * resolves through the unified channel plugin registry, which production
 * populates with the scan loader AND activates through the declarative
 * catalog. These tests populate both, statically, so the TS transformer
 * handles every module deterministically (no dynamic import):
 *
 * 1. Importing the register modules registers ALL channel plugins
 *    (9 channel packages + the 20-channel simple family);
 * 2. Loading the SHIPPED catalog applies the production activation truth
 *    (enabled/primary per plugin) — the same document the boot loads. A
 *    plugin disabled in the shipped catalog therefore fails factory
 *    construction tests BY DESIGN (P8/S4: disabled plugins serve nothing).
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
import { getChannelPluginRegistry } from '../../../../../../src/domain/channels/infrastructure/gateway/ChannelPluginRegistry.js';
import { readChannelPluginCatalogRaw } from '../../../../../../src/domain/channels/infrastructure/gateway/channelPluginCatalogFile.js';

getChannelPluginRegistry().loadChannelPluginCatalog(readChannelPluginCatalogRaw());
