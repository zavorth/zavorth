import { LiveImapSmtpMailboxAdapter } from '../../services/personal-ops/adapters/LiveImapSmtpMailboxAdapter.js';
import { LiveCaldavCalendarAdapter } from '../../services/personal-ops/adapters/LiveCaldavCalendarAdapter.js';
import { BaileysWhatsAppChannelAdapter } from '../../gateways/channels/whatsapp/BaileysWhatsAppChannelAdapter.js';
import { GatewayEventBus } from '../../gateways/events/GatewayEventBus.js';
import { ChannelPolicyManager } from '../../channels/policies/ChannelPolicyManager.js';
import type { ZavorthCliFlags, CliWriter, CliExecutionResult } from '../ZavorthCliContract.js';

export interface ConnectTargetStatus {
  target: string;
  status: 'connected' | 'configured' | 'stand-by' | 'unconfigured';
  description: string;
}

/**
 * Handles the 'zavorth connect' command suite (F16.2).
 * Provides guided, interactive, and flag-based workflows for physical connections:
 * - Real Email (IMAP/SMTP with TLS and push IDLE)
 * - Real Calendar (RFC 4791 CalDAV / iCalendar)
 * - Native WhatsApp (Baileys client with QR code pairing)
 * - Transaction Plane Connectors (Stripe, PIX, Open Banking)
 */
function getArgValue(args: string[], flagName: string): string | undefined {
  const flag = flagName.startsWith('--') ? flagName : `--${flagName}`;
  const idx = args.indexOf(flag);
  if (idx !== -1 && idx + 1 < args.length && !args[idx + 1].startsWith('--')) {
    return args[idx + 1];
  }
  return undefined;
}

export async function handleZavorthConnectCliCommand(params: {
  args: string[];
  flags: ZavorthCliFlags;
  writer: CliWriter;
}): Promise<CliExecutionResult> {
  const { args, flags, writer } = params;
  const target = (args[0] || '').trim().toLowerCase();

  // 1. Email Connection Wizard / Probe
  if (target === 'email' || target === 'imap' || target === 'smtp') {
    const imapHost = (getArgValue(args, 'imap-host') || getArgValue(args, 'host') || process.env.EMAIL_IMAP_HOST || '').trim();
    const imapPort = Number(getArgValue(args, 'imap-port') || process.env.EMAIL_IMAP_PORT || 993);
    const smtpHost = (getArgValue(args, 'smtp-host') || process.env.EMAIL_SMTP_HOST || imapHost).trim();
    const smtpPort = Number(getArgValue(args, 'smtp-port') || process.env.EMAIL_SMTP_PORT || 465);
    const username = (getArgValue(args, 'user') || getArgValue(args, 'username') || process.env.EMAIL_USERNAME || '').trim();
    const password = (getArgValue(args, 'password') || getArgValue(args, 'pass') || process.env.EMAIL_PASSWORD || '').trim();

    if (!imapHost || !username) {
      const guidance = [
        'Zavorth Physical Email Connector (IMAP / SMTP)',
        '------------------------------------------------',
        'Connects to any standard email provider (Gmail, Outlook, iCloud, Fastmail, self-hosted).',
        '',
        'Usage:',
        '  zavorth connect email --imap-host imap.example.com --smtp-host smtp.example.com --user you@example.com --pass secret [--test]',
        '',
        'Environment variables recognized:',
        '  EMAIL_IMAP_HOST, EMAIL_IMAP_PORT (default 993)',
        '  EMAIL_SMTP_HOST, EMAIL_SMTP_PORT (default 465)',
        '  EMAIL_USERNAME, EMAIL_PASSWORD',
      ].join('\n');
      writer.line(guidance);
      return { ok: true, handled: true, output: [guidance], error: null };
    }

    writer.line(`Probing physical connection to ${imapHost}:${imapPort} (IMAP) and ${smtpHost}:${smtpPort} (SMTP)...`);
    const adapter = new LiveImapSmtpMailboxAdapter({
      imapHost,
      imapPort,
      smtpHost,
      smtpPort,
      username,
      password,
    });

    const result = await adapter.testConnection();
    const lines = [
      'Email Connection Probe Results:',
      `  IMAP (${imapHost}:${imapPort}): ${result.imapOk ? 'CONNECTED (TLS OK)' : 'FAILED'}`,
      `  SMTP (${smtpHost}:${smtpPort}): ${result.smtpOk ? 'CONNECTED (TLS OK)' : 'FAILED'}`,
    ];
    if (result.error) {
      lines.push(`  Diagnostic: ${result.error}`);
    }

    const output = lines.join('\n');
    writer.line(output);
    return { ok: result.imapOk && result.smtpOk, handled: true, output: lines, error: result.error || null };
  }

  // 2. Calendar Connection Wizard / Probe
  if (target === 'calendar' || target === 'caldav') {
    const caldavUrl = (getArgValue(args, 'url') || getArgValue(args, 'caldav-url') || process.env.CALDAV_URL || '').trim();
    const username = (getArgValue(args, 'user') || getArgValue(args, 'username') || process.env.CALDAV_USERNAME || '').trim();
    const password = (getArgValue(args, 'password') || getArgValue(args, 'pass') || process.env.CALDAV_PASSWORD || '').trim();

    if (!caldavUrl || !username) {
      const guidance = [
        'Zavorth Physical Calendar Connector (CalDAV RFC 4791)',
        '-----------------------------------------------------',
        'Connects to Nextcloud, Apple iCloud, Google Calendar, Radicale, Fastmail.',
        '',
        'Usage:',
        '  zavorth connect calendar --url https://caldav.example.com/dav/ --user username --pass password',
        '',
        'Environment variables recognized:',
        '  CALDAV_URL, CALDAV_USERNAME, CALDAV_PASSWORD',
      ].join('\n');
      writer.line(guidance);
      return { ok: true, handled: true, output: [guidance], error: null };
    }

    writer.line(`Probing CalDAV endpoint at ${caldavUrl}...`);
    const adapter = new LiveCaldavCalendarAdapter({
      caldavUrl,
      username,
      password,
    });

    const now = new Date();
    const oneWeekLater = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    const events = await adapter.listEvents({ from: now, to: oneWeekLater });

    const lines = [
      'Calendar Probe Results:',
      `  Endpoint: ${caldavUrl}`,
      `  Status: CONNECTED (Found ${events.length} synchronized events in next 7 days)`,
    ];
    const output = lines.join('\n');
    writer.line(output);
    return { ok: true, handled: true, output: lines, error: null };
  }

  // 3. WhatsApp Connection Wizard / QR Pairing
  if (target === 'whatsapp') {
    const mode = (getArgValue(args, 'mode') || 'baileys').toLowerCase();

    if (mode === 'cloud') {
      const guidance = [
        'WhatsApp Meta Cloud API Setup:',
        '  1. Configure WHATSAPP_API_KEY with your Meta System User token.',
        '  2. Configure WHATSAPP_PHONE_NUMBER_ID with your verified sender ID.',
        '  3. Set inbound webhook URL in Meta App Dashboard to https://your-domain/api/channels/whatsapp/webhook',
      ].join('\n');
      writer.line(guidance);
      return { ok: true, handled: true, output: [guidance], error: null };
    }

    writer.line('Initializing native WhatsApp client with Baileys engine...');
    const bus = new GatewayEventBus();
    const policy = new ChannelPolicyManager();
    const adapter = new BaileysWhatsAppChannelAdapter(bus, policy, { printQrInTerminal: true });
    await adapter.initialize();

    const status = adapter.getStatus();
    const lines = [
      'WhatsApp Native Pairing Status:',
      `  Engine: Baileys in-process`,
      `  Status: ${status.toUpperCase()}`,
    ];

    if (status === 'qr_ready') {
      const qr = adapter.getLatestQr();
      if (qr) {
        lines.push('Scan the QR code above with WhatsApp -> Linked Devices on your phone.');
      }
    } else if (status === 'degraded') {
      lines.push('Driver is in stand-by mode (install @whiskeysockets/baileys for active in-process socket).');
    }

    const output = lines.join('\n');
    writer.line(output);
    return { ok: true, handled: true, output: lines, error: null };
  }

  // 4. Default: Overview of all physical & transactional connectors
  const targets: ConnectTargetStatus[] = [
    { target: 'email', status: process.env.EMAIL_IMAP_HOST ? 'configured' : 'stand-by', description: 'Real IMAP/SMTP mailboxes with push IDLE' },
    { target: 'calendar', status: process.env.CALDAV_URL ? 'configured' : 'stand-by', description: 'CalDAV / RFC 4791 calendars' },
    { target: 'whatsapp', status: 'stand-by', description: 'Native Baileys WhatsApp client / Meta Cloud API' },
    { target: 'stripe', status: process.env.STRIPE_SECRET_KEY ? 'configured' : 'stand-by', description: 'Stripe transaction plane connector' },
    { target: 'pix', status: process.env.PIX_API_KEY ? 'configured' : 'stand-by', description: 'BACEN / BaaS PIX instant payment connector' },
    { target: 'openbanking', status: process.env.OPEN_BANKING_KEY ? 'configured' : 'stand-by', description: 'Open Banking / Open Finance data and payment initiation' },
  ];

  if (flags.json) {
    const jsonOutput = JSON.stringify(targets, null, 2);
    writer.line(jsonOutput);
    return { ok: true, handled: true, output: [jsonOutput], error: null };
  }

  const lines = [
    'Zavorth Universal Physical & Transactional Connectors (F16.2 & F16.3)',
    '===================================================================',
    'Connect real external channels, mailboxes, calendars, and payment rails.',
    '',
    'Available Connectors:',
    ...targets.map((t) => `  • ${t.target.padEnd(14)} [${t.status.toUpperCase().padEnd(10)}] ${t.description}`),
    '',
    'Usage:',
    '  zavorth connect email            Connect IMAP / SMTP email',
    '  zavorth connect calendar         Connect CalDAV calendar',
    '  zavorth connect whatsapp         Pair native WhatsApp client via QR code',
    '  zavorth connect stripe           Connect Stripe payment processing',
    '  zavorth connect pix              Connect PIX payment processing',
    '  zavorth connect openbanking      Connect Open Banking rails',
  ];

  const output = lines.join('\n');
  writer.line(output);
  return { ok: true, handled: true, output: lines, error: null };
}
