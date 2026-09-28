import type { WhatsAppGateway } from './whatsapp/WhatsAppGateway.js';

export interface WhatsAppBridgeAutostartInput {
  readonly gateway: WhatsAppGateway | undefined;
  readonly log: (level: 'info' | 'warn', source: string, message: string) => void;
  readonly env?: Record<string, string | undefined>;
}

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

export async function startWhatsAppBridgeAutostart(input: WhatsAppBridgeAutostartInput): Promise<void> {
  try {
    const { baileysProvider, autoBridge, autoPoll } = shouldAutostartWhatsAppBridge(input.env || process.env);
    if (!baileysProvider || (!autoBridge && !autoPoll)) {
      return;
    }
    const { getWhatsAppBridgeSupervisor, getWhatsAppBridgeInboundPoller } = await import(
      '../../services/WhatsAppBridgeRuntime.js'
    );
    const supervisor = getWhatsAppBridgeSupervisor(process.cwd());
    if (autoBridge) {
      const started = await supervisor.start();
      input.log(
        'info',
        'WhatsAppBridgeSupervisor',
        `Baileys T2 bridge autostart desired=${started.desired} running=${started.process.running} packageReady=${started.packageReady}.`,
      );
    }
    if (autoPoll) {
      const poller = getWhatsAppBridgeInboundPoller({
        gateway: input.gateway,
        bridgeUrl: supervisor.bridgeUrl,
      });
      poller.start();
      input.log(
        'info',
        'WhatsAppBridgeInboundPoller',
        `Baileys inbound long-poll started against ${supervisor.bridgeUrl}/messages.`,
      );
    }
  } catch (error: unknown) {
    input.log(
      'warn',
      'WhatsAppBridgeSupervisor',
      `Baileys bridge bootstrap skipped: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}
