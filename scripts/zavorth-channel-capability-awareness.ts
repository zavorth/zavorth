#!/usr/bin/env tsx
import { ZavorthChannelCapabilityAwarenessService } from '../src/domain/channels/application/capabilities/ZavorthChannelCapabilityAwarenessService.js';
import type { ChannelCapabilityChannel } from '../src/contracts/channel/ChannelCapabilityContract.js';
import { loadChannelGatewayModules } from '../src/domain/channels/infrastructure/gateway/loadChannelGatewayModules.js';

// Registration diagnostics are logs, not data: keep stdout reserved for the
// --json payload so this report stays machine-readable.
console.info = (...args: unknown[]) => console.error(...args);

async function main() {
  const args = parseArgs(process.argv.slice(2));
  // Channel surfaces exist only after their plugins are adopted: the registry
  // carries no channel seed. Loading the plugins here is the same registration
  // path the runtime uses, so the report reflects real channel profiles.
  await loadChannelGatewayModules();
  const service = new ZavorthChannelCapabilityAwarenessService({
    now: () => new Date(args.now || new Date().toISOString()),
  });
  const snapshot = service.buildSnapshot({ channel: args.channel });
  if (args.json) {
    console.log(JSON.stringify(snapshot, null, 2));
    return;
  }
  console.log(service.renderReport(snapshot));
}

function parseArgs(argv: string[]) {
  const args = {
    json: false,
    channel: null as ChannelCapabilityChannel | null,
    now: '',
  };
  for (const arg of argv) {
    if (arg === '--json') args.json = true;
    else if (arg.startsWith('--channel=')) args.channel = normalizeChannel(arg.slice('--channel='.length));
    else if (arg.startsWith('--now=')) args.now = arg.slice('--now='.length);
  }
  return args;
}

function normalizeChannel(value: string): ChannelCapabilityChannel | null {
  const normalized = String(value || '').trim().toLowerCase();
  const allowed = new Set<ChannelCapabilityChannel>([
    'telegram',
    'discord',
    'whatsapp',
    'signal',
    'imessage',
    'cli',
    'web',
    'slack',
    'instagram',
    'teams',
    'email',
  ]);
  return allowed.has(normalized as ChannelCapabilityChannel)
    ? normalized as ChannelCapabilityChannel
    : null;
}

main().catch((error) => {
  console.error(error?.message || error);
  process.exitCode = 1;
});
