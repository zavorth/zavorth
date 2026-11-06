import { defaultChannelGatewayRegistry } from '../../../domain/channels/infrastructure/gateway/ChannelGatewayRegistry';
import { defaultChannelDeliveryLedgerService } from '../../../domain/channels/application/ledger/ChannelDeliveryLedgerService';
import { loadDiskChannelPlugins } from '../../../domain/providers/infrastructure/plugins/PluginLoader.js';
import type { ZavorthCliFlags, CliWriter, CliExecutionResult } from '../ZavorthCliContract.js';

export interface ChannelStatusRow {
  readonly profileId: string;
  readonly profileLabel: string;
  readonly rbacRole: string;
  readonly id: string;
  readonly label: string;
  readonly configured: boolean;
  readonly transport: string;
  readonly status: 'Live' | 'Degraded' | 'Unavailable';
  readonly lastConfirmedDelivery: string | null;
  readonly reason: string;
}

/**
 * Handles the 'zavorth channels' command suite.
 * Inspects real transports, probes readiness, and verifies delivery ledgers.
 */
export async function handleZavorthChannelsCliCommand(params: {
  args: string[];
  flags: ZavorthCliFlags;
  writer: CliWriter;
}): Promise<CliExecutionResult> {
  const { args, flags, writer } = params;
  const subCommand = (args[0] || 'status').trim().toLowerCase();

  if (subCommand === 'status' || subCommand === 'list') {
    const descriptors = defaultChannelGatewayRegistry.listPlatformDescriptors();
    const profiles = defaultChannelGatewayRegistry.listServedProfiles();
    const rows: ChannelStatusRow[] = [];

    for (const profile of profiles) {
      for (const descriptor of descriptors) {
        const readiness = await defaultChannelGatewayRegistry.probeProfileReadiness(profile.id, descriptor.id);
        const lastDelivery = defaultChannelDeliveryLedgerService.getLastConfirmedDelivery(descriptor.id, profile.id);

        const isLive = readiness.ready && readiness.mode === 'live';
        const isDegraded = readiness.mode === 'degraded' || (!readiness.ready && (readiness.reason?.includes('file-outbox') || descriptor.transportType === 'bridge-http' || descriptor.transportType === 'local-outbox'));
        const status: 'Live' | 'Degraded' | 'Unavailable' = isLive
          ? 'Live'
          : isDegraded
            ? 'Degraded'
            : 'Unavailable';

        const transport = descriptor.transportType || (isLive ? 'native-api' : 'local-outbox');

        rows.push({
          profileId: profile.id,
          profileLabel: profile.label,
          rbacRole: profile.rbacRole,
          id: descriptor.id,
          label: descriptor.label || descriptor.id,
          configured: readiness.ready,
          transport,
          status,
          lastConfirmedDelivery: lastDelivery?.timestamp || null,
          reason: readiness.reason || '',
        });
      }
    }

    if (flags.json) {
      const jsonOutput = JSON.stringify(rows, null, 2);
      writer.line(jsonOutput);
      return { ok: true, handled: true, output: [jsonOutput], error: null };
    }

    const header = [
      padEnd('Profile', 14),
      padEnd('Channel', 14),
      padEnd('Role', 10),
      padEnd('Configured', 12),
      padEnd('Transport', 14),
      padEnd('Status', 14),
      'Last Delivery',
    ].join(' | ');

    const separator = '-'.repeat(header.length + 10);
    const lines: string[] = [
      'Zavorth Served Profile × Channel Matrix & Transport Ledger',
      separator,
      header,
      separator,
    ];

    for (const row of rows) {
      const lastDeliveryFormatted = row.lastConfirmedDelivery
        ? new Date(row.lastConfirmedDelivery).toLocaleString()
        : 'Never';

      const line = [
        padEnd(row.profileId, 14),
        padEnd(row.label, 14),
        padEnd(row.rbacRole, 10),
        padEnd(row.configured ? 'Yes' : 'No', 12),
        padEnd(row.transport, 14),
        padEnd(row.status, 14),
        lastDeliveryFormatted,
      ].join(' | ');

      lines.push(line);
    }

    lines.push(separator);
    lines.push(`Matrix cells: ${rows.length} | Profiles: ${profiles.length} | Channels: ${descriptors.length} | Live: ${rows.filter((r) => r.status === 'Live').length}`);

    const outputText = lines.join('\n');
    writer.line(outputText);
    return { ok: true, handled: true, output: lines, error: null };
  }

  if (subCommand === 'ledger' || subCommand === 'history') {
    const limitArg = parseInt(args[1] || '20', 10);
    const limit = Number.isFinite(limitArg) && limitArg > 0 ? limitArg : 20;
    const entries = defaultChannelDeliveryLedgerService.getRecentDeliveries(limit);

    if (flags.json) {
      const jsonOutput = JSON.stringify(entries, null, 2);
      writer.line(jsonOutput);
      return { ok: true, handled: true, output: [jsonOutput], error: null };
    }

    const lines: string[] = [
      `Channel Delivery Ledger (Last ${entries.length} records):`,
      '------------------------------------------------------------------------------------------------',
    ];

    if (entries.length === 0) {
      lines.push('No delivery records found in the ledger.');
    } else {
      for (const entry of entries) {
        lines.push(`[${entry.timestamp}] ${entry.channel.toUpperCase()} -> ${entry.target || 'broadcast'} | status: ${entry.status.toUpperCase()} | transport: ${entry.transport} | confirmed: ${entry.confirmedDelivery}${entry.reason ? ` | reason: ${entry.reason}` : ''}`);
      }
    }

    const outputText = lines.join('\n');
    writer.line(outputText);
    return { ok: true, handled: true, output: lines, error: null };
  }

  if (subCommand === 'reload' || subCommand === 'plugins') {
    const loadResult = await loadDiskChannelPlugins();
    const payload = {
      loaded: loadResult.loaded,
      failed: loadResult.failed,
      total: loadResult.loaded.length + loadResult.failed.length,
    };

    if (flags.json) {
      const jsonOutput = JSON.stringify(payload, null, 2);
      writer.line(jsonOutput);
      return { ok: loadResult.failed.length === 0, handled: true, output: [jsonOutput], error: null };
    }

    const lines: string[] = ['Channel Plugin Hot-Reload (Door 2):'];
    if (loadResult.loaded.length === 0 && loadResult.failed.length === 0) {
      lines.push('No channel plugins found in plugins/channels/ or ZAVORTH_HOME/plugins/channels/.');
    }
    for (const loadedId of loadResult.loaded) {
      lines.push(`  [loaded] ${loadedId}`);
    }
    for (const failure of loadResult.failed) {
      lines.push(`  [failed] ${failure.dir}: ${failure.error}`);
    }
    const outputText = lines.join('\n');
    writer.line(outputText);
    return { ok: loadResult.failed.length === 0, handled: true, output: lines, error: null };
  }

  const helpText = [
    'Usage: zavorth channels <command> [options]',
    '',
    'Commands:',
    '  status             Display readiness, real transports, and delivery status for all channels (default)',
    '  ledger [limit]     Display recent message delivery ledger records',
    '  reload             Hot-reload channel plugins from disk (Door 2) without restarting',
    '',
    'Options:',
    '  --json             Output results as formatted JSON',
  ].join('\n');

  writer.line(helpText);
  return { ok: true, handled: true, output: [helpText], error: null };
}

function padEnd(str: string, targetLength: number): string {
  if (str.length >= targetLength) {
    return str;
  }
  return str + ' '.repeat(targetLength - str.length);
}
