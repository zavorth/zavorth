import { logger } from '../../../../../logger.js';
import type { RuntimeCapabilityBootContext } from '../../../../../contracts/runtime/RuntimeCapabilityDescriptor.js';
import type { WhatsAppGateway } from '../whatsapp/WhatsAppGateway.js';

export type WhatsAppBridgeAutostartLog = RuntimeCapabilityBootContext['log'];

export function shouldAutostartWhatsAppBridge(env: Record<string, string | undefined>): {
  readonly baileysProvider: boolean;
  readonly autoBridge: boolean;
  readonly autoPoll: boolean;
} {
  const provider = String(env.WHATSAPP_PROVIDER || '').trim().toLowerCase();
  const autoBridge = ['1', 'true', 'on', 'yes'].includes(
    String(env.WHATSAPP_BRIDGE_AUTOSTART || '').trim().toLowerCase(),
  );
  const autoPoll = ['1', 'true', 'on', 'yes'].includes(
    String(env.WHATSAPP_BRIDGE_POLL || '').trim().toLowerCase(),
  );
  return { baileysProvider: provider === 'baileys', autoBridge, autoPoll };
}

/**
 * Boot sidecar declared on the WhatsApp descriptor (`boot.sidecars`): starts the
 * Baileys T2 bridge supervisor process when the environment asks for it. The
 * generic channel boot loop invokes it like any other channel sidecar — no
 * special-case call in bootstrap.
 */
export async function startWhatsAppBridgeSupervisorSidecar(
  log: WhatsAppBridgeAutostartLog,
  env: Record<string, string | undefined> = process.env,
): Promise<void> {
  try {
    const { baileysProvider, autoBridge } = shouldAutostartWhatsAppBridge(env);
    if (!baileysProvider || !autoBridge) {
      return;
    }
    const { getWhatsAppBridgeSupervisor } = await import('../../../../../domain/channels/infrastructure/plugins/whatsapp/WhatsAppBridgeRuntime.js');
    const supervisor = getWhatsAppBridgeSupervisor(process.cwd());
    const started = await supervisor.start();
    log(
      'info',
      'WhatsAppBridgeSupervisor',
      `Baileys T2 bridge autostart desired=${started.desired} running=${started.process.running} packageReady=${started.packageReady}.`,
    );
  } catch (error: unknown) {
    log(
      'warn',
      'WhatsAppBridgeSupervisor',
      `Baileys bridge bootstrap skipped: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

/**
 * Inbound poller binding — owned by `WhatsAppGateway.start()`: the gateway is
 * the only holder of its inbound message handlers, so it attaches itself to the
 * poller singleton when the environment asks for Baileys polling.
 */
export async function startWhatsAppBridgeInboundPoller(input: {
  readonly gateway: Pick<WhatsAppGateway, 'onMessageReceived' | 'handleWebhookEvent'>;
  readonly log?: WhatsAppBridgeAutostartLog;
  readonly env?: Record<string, string | undefined>;
}): Promise<void> {
  const log = input.log ?? ((level, source, message) => {
    if (level === 'warn') {
      logger.warn(`[${source}] ${message}`);
      return;
    }
    logger.info(`[${source}] ${message}`);
  });
  try {
    const { baileysProvider, autoPoll } = shouldAutostartWhatsAppBridge(input.env || process.env);
    if (!baileysProvider || !autoPoll) {
      return;
    }
    const { getWhatsAppBridgeSupervisor, getWhatsAppBridgeInboundPoller } = await import(
      '../../../../../domain/channels/infrastructure/plugins/whatsapp/WhatsAppBridgeRuntime.js'
    );
    const supervisor = getWhatsAppBridgeSupervisor(process.cwd());
    const poller = getWhatsAppBridgeInboundPoller({
      gateway: input.gateway,
      bridgeUrl: supervisor.bridgeUrl,
    });
    poller.start();
    log(
      'info',
      'WhatsAppBridgeInboundPoller',
      `Baileys inbound long-poll started against ${supervisor.bridgeUrl}/messages.`,
    );
  } catch (error: unknown) {
    log(
      'warn',
      'WhatsAppBridgeInboundPoller',
      `Baileys inbound poller bootstrap skipped: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}
