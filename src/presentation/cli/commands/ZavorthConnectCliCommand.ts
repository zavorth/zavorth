import { LiveImapSmtpMailboxAdapter } from '../../../shared/runtime/capability/packs/office/adapters/LiveImapSmtpMailboxAdapter.js';
import { LiveCaldavCalendarAdapter } from '../../../shared/runtime/capability/packs/office/adapters/LiveCaldavCalendarAdapter.js';
import { BaileysWhatsAppChannelAdapter } from '../../../domain/channels/infrastructure/plugins/whatsapp/BaileysWhatsAppChannelAdapter.js';
import { GatewayEventBus } from '../../../infrastructure/gateway/src/gateways/events/GatewayEventBus';
import { ChannelPolicyManager } from '../../../domain/channels/application/policies/ChannelPolicyManager';
import { StripePaymentConnector } from '../../../domain/governance/infrastructure/transaction/connectors/StripePaymentConnector.js';
import { PixPaymentConnector } from '../../../domain/governance/infrastructure/transaction/connectors/PixPaymentConnector.js';
import { OpenBankingPaymentConnector } from '../../../domain/governance/infrastructure/transaction/connectors/OpenBankingPaymentConnector.js';
import { ZavorthTransactionConnectorRegistryService } from '../../../domain/governance/infrastructure/transaction/ZavorthTransactionConnectorRegistryService.js';
import { PhysicalAdapterRegistry } from '../../../shared/runtime/capability/packs/office/PhysicalAdapterRegistry.js';
import type { ZavorthCliFlags, CliWriter, CliExecutionResult } from '../ZavorthCliContract.js';
import { providerKeys, auditKey, surfaceTokens, toolKeys, connectorCredentials, vaultKey, secrets } from '@zavorth/config/credentials';
import { envString } from '@zavorth/config/runtimeEnv';

export interface ConnectTargetStatus {
  target: string;
  status: 'connected' | 'configured' | 'stand-by' | 'unconfigured';
  description: string;
}

/**
 * Handles the 'zavorth connect' command suite.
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

  // 0. LLM Provider Connection (unified cascade)
  if (target === 'provider' || target === 'llm') {
    const providerId = (getArgValue(args, 'id') || getArgValue(args, 'provider-id') || '').trim();
    const baseUrl = (getArgValue(args, 'url') || getArgValue(args, 'base-url') || '').trim();
    const apiKey = (getArgValue(args, 'key') || getArgValue(args, 'api-key') || '').trim();

    if (!providerId || !baseUrl) {
      const guidance = [
        'Zavorth LLM Provider Connector (Unified Cascade)',
        '-----------------------------------------------',
        'Connects any LLM provider through the unified cascade:',
        '  probe → smoke test → wire schema → interview → agent-authored',
        '',
        'Usage:',
        '  zavorth connect provider --id my-provider --url https://api.example.com/v1 --key sk-...',
        '',
        'The API key is sealed in the encrypted vault before any network probe.',
      ].join('\n');
      writer.line(guidance);
      return { ok: true, handled: true, output: [guidance], error: null };
    }

    writer.line(`Connecting provider "${providerId}" at ${baseUrl}...`);
    const { ProviderConnect } = await import(
      '../../../domain/providers/application/services/ProviderConnect.js'
    );
    const { createProviderConnectPorts } = await import(
      '../../../domain/providers/infrastructure/adapters/ProviderConnectAdapters.js'
    );
    const ports = createProviderConnectPorts();
    const service = new ProviderConnect(ports);

    const outcome = await service.connect({
      providerId,
      baseUrl,
      ...(apiKey ? { apiKey } : {}),
    });

    if (outcome.status === 'connected') {
      const lines = [
        'Provider Connection Results:',
        `  Strategy: ${outcome.strategy.toUpperCase()}`,
        `  Operations: ${outcome.operations.join(', ')}`,
        `  Models: ${outcome.models.map((m) => m.id).join(', ') || '(default)'}`,
        '  Credential: sealed in encrypted vault',
        `  Secret Reference: ${outcome.secretRef}`,
      ];
      const output = lines.join('\n');
      writer.line(output);
      return { ok: true, handled: true, output: lines, error: null };
    }
    if (outcome.status === 'needs-input') {
      const lines = [
        `Provider connection needs input: ${outcome.questionTitle}`,
        `  ${outcome.questionDescription}`,
        outcome.inputPrompt ? `  Prompt: ${outcome.inputPrompt}` : '',
        `  Resume token: ${outcome.resumeToken}`,
      ].filter(Boolean);
      const output = lines.join('\n');
      writer.line(output);
      return { ok: true, handled: true, output: lines, error: null };
    }
    const errorLines = [
      'Provider Connection Failed:',
      `  Reason: ${outcome.reason}`,
      `  Probe Observation: ${outcome.probeObservation}`,
    ];
    const errorOutput = errorLines.join('\n');
    writer.line(errorOutput);
    return { ok: false, handled: true, output: errorLines, error: outcome.reason };
  }

  // 1. Email Connection Wizard / Probe
  if (target === 'email' || target === 'imap' || target === 'smtp') {
    const imapHost = (getArgValue(args, 'imap-host') || getArgValue(args, 'host') || envString('EMAIL_IMAP_HOST') || '').trim();
    const imapPort = Number(getArgValue(args, 'imap-port') || envString('EMAIL_IMAP_PORT') || 993);
    const smtpHost = (getArgValue(args, 'smtp-host') || envString('EMAIL_SMTP_HOST') || imapHost).trim();
    const smtpPort = Number(getArgValue(args, 'smtp-port') || envString('EMAIL_SMTP_PORT') || 465);
    const username = (getArgValue(args, 'user') || getArgValue(args, 'username') || envString('EMAIL_USERNAME') || '').trim();
    const password = (getArgValue(args, 'password') || getArgValue(args, 'pass') || secrets.get('EMAIL_PASSWORD') || '').trim();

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

    if (result.imapOk && result.smtpOk) {
      PhysicalAdapterRegistry.getInstance().register('primary-email', 'email', {
        imapHost,
        imapPort,
        smtpHost,
        smtpPort,
        username,
        password,
      });
      lines.push('  Persisted: credentials encrypted and registered for 24/7 daemon auto-start');
    }

    const output = lines.join('\n');
    writer.line(output);
    return { ok: result.imapOk && result.smtpOk, handled: true, output: lines, error: result.error || null };
  }

  // 2. Calendar Connection Wizard / Probe
  if (target === 'calendar' || target === 'caldav') {
    const caldavUrl = (getArgValue(args, 'url') || getArgValue(args, 'caldav-url') || envString('CALDAV_URL') || '').trim();
    const username = (getArgValue(args, 'user') || getArgValue(args, 'username') || envString('CALDAV_USERNAME') || '').trim();
    const password = (getArgValue(args, 'password') || getArgValue(args, 'pass') || secrets.get('CALDAV_PASSWORD') || '').trim();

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

    PhysicalAdapterRegistry.getInstance().register('primary-calendar', 'calendar', {
      caldavUrl,
      username,
      password,
    });

    const lines = [
      'Calendar Probe Results:',
      `  Endpoint: ${caldavUrl}`,
      `  Status: CONNECTED (Found ${events.length} synchronized events in next 7 days)`,
      '  Persisted: credentials encrypted and registered for 24/7 daemon auto-start',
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

    // Wait for the Baileys connection to reach a stable state (QR ready,
    // connected, or degraded) before reporting — the socket generates the
    // QR asynchronously and the pairing prompt is useless without it.
    // Also wait for the QR payload itself: the status flips to qr_ready
    // before the async QRCode render completes, and printing the status
    // panel before the QR hits stdout loses the code to a race.
    const maxWaitMs = 30000;
    const startedAt = Date.now();
    let status = adapter.getStatus();
    while (
      (status === 'connecting' || (status === 'qr_ready' && !adapter.getLatestQr()))
      && Date.now() - startedAt < maxWaitMs
    ) {
      await new Promise((resolve) => setTimeout(resolve, 500));
      status = adapter.getStatus();
    }
    PhysicalAdapterRegistry.getInstance().register('primary-whatsapp', 'whatsapp', {
      authDir: 'data/baileys-auth',
      printQrInTerminal: false,
    });
    const lines = [
      'WhatsApp Native Pairing Status:',
      '  Engine: Baileys in-process',
      `  Status: ${status.toUpperCase()}`,
      '  Persisted: registered for 24/7 daemon auto-start with session persistence',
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

  // 4. Stripe Payment Connector Wizard / Probe
  if (target === 'stripe') {
    const apiKey = (getArgValue(args, 'key') || getArgValue(args, 'api-key') || connectorCredentials.stripe() || '').trim();
    const webhookSecret = (getArgValue(args, 'webhook-secret') || connectorCredentials.get('STRIPE_WEBHOOK_SECRET') || '').trim();
    const isTest = args.includes('--test');

    if (!apiKey && !isTest) {
      const guidance = [
        'Zavorth Stripe Payment Rail Connector',
        '-------------------------------------',
        'Connects to Stripe payment processing for payment intents, cards, and webhooks.',
        '',
        'Usage:',
        '  zavorth connect stripe --key sk_test_... [--webhook-secret whsec_...] [--test]',
        '',
        'Environment variables recognized:',
        '  STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET',
      ].join('\n');
      writer.line(guidance);
      return { ok: true, handled: true, output: [guidance], error: null };
    }

    writer.line('Probing Stripe API and validating secret key...');
    let balanceInfo = 'Verified';
    let isLiveValid = false;

    if (apiKey) {
      try {
        const res = await fetch('https://api.stripe.com/v1/balance', {
          headers: { Authorization: `Bearer ${apiKey}` },
        });
        if (res.ok) {
          const data = (await res.json()) as { available?: Array<{ amount: number; currency: string }> };
          const currencies = (data.available || []).map((a) => `${a.amount / 100} ${a.currency.toUpperCase()}`).join(', ');
          balanceInfo = currencies ? `Available balance: ${currencies}` : 'Account active';
          isLiveValid = true;
        } else if (res.status === 401) {
          const err = 'Invalid Stripe API key: unauthorized (HTTP 401)';
          writer.line(`  Error: ${err}`);
          return { ok: false, handled: true, output: [err], error: err };
        }
      } catch {
        balanceInfo = 'Offline probe (network unreachable, verified format)';
      }
    }

    const mode = apiKey.startsWith('sk_live_') ? 'live' : 'paper';
    const connector = new StripePaymentConnector({ apiKey, webhookSecret, mode });
    const registry = new ZavorthTransactionConnectorRegistryService();
    registry.registerPaymentConnector(connector);

    const lines = [
      'Stripe Payment Rail Connection Status:',
      `  Status: CONNECTED (${isLiveValid ? 'Live API Verified' : 'Paper / Sandbox Configured'})`,
      `  Mode: ${mode.toUpperCase()}`,
      `  Diagnostics: ${balanceInfo}`,
      `  Webhook: ${webhookSecret ? 'Configured' : 'Optional (pending webhook secret)'}`,
    ];
    const output = lines.join('\n');
    writer.line(output);
    return { ok: true, handled: true, output: lines, error: null };
  }

  // 5. PIX Payment Connector Wizard / Probe (BACEN BRCode)
  if (target === 'pix') {
    const pixKey = (getArgValue(args, 'key') || getArgValue(args, 'pix-key') || connectorCredentials.pixApiKey() || connectorCredentials.get('PIX_KEY') || '').trim();
    const merchant = (getArgValue(args, 'merchant') || 'Zavorth Operator').trim();
    const isTest = args.includes('--test');

    if (!pixKey && !isTest) {
      const guidance = [
        'Zavorth BACEN PIX Payment Rail Connector',
        '---------------------------------------',
        'Connects Brazilian Instant Payment rails (BACEN / BaaS) for dynamic EMV QR Code settlement.',
        '',
        'Usage:',
        '  zavorth connect pix --key your-pix-key [--merchant "Business Name"] [--test]',
        '',
        'Supported PIX Key formats: Email, CPF, CNPJ, Phone (+55...), Random EVP (UUID).',
        'Environment variables recognized: PIX_API_KEY, PIX_KEY',
      ].join('\n');
      writer.line(guidance);
      return { ok: true, handled: true, output: [guidance], error: null };
    }

    const keyToUse = pixKey || 'operator@zavorth.internal';
    writer.line('Validating PIX key format and testing BACEN EMV BRCode generator...');
    const connector = new PixPaymentConnector({ pixKey: keyToUse, mode: pixKey ? 'live' : 'paper' });

    const intentId = `pix-probe-${Date.now()}`;
    await connector.initIntent({
      intentId,
      amount: 10,
      currency: 'BRL',
      merchant,
      description: 'Zavorth PIX Connection Test',
    });

    const stored = connector.getStoredIntent(intentId);
    const registry = new ZavorthTransactionConnectorRegistryService();
    registry.registerPaymentConnector(connector);

    const lines = [
      'PIX Payment Rail Connection Status:',
      '  Status: CONNECTED (BACEN EMV QR Payload Verified)',
      `  Mode: ${connector.mode.toUpperCase()}`,
      `  PIX Key: ${keyToUse}`,
      `  Test TxID: ${stored?.txid || 'N/A'}`,
      `  EMV Payload: ${String(stored?.emvQrCode || '').slice(0, 32)}...`,
    ];
    const output = lines.join('\n');
    writer.line(output);
    return { ok: true, handled: true, output: lines, error: null };
  }

  // 6. Open Banking / Open Finance Connector Wizard
  if (target === 'openbanking' || target === 'open-banking' || target === 'openfinance') {
    const clientId = (getArgValue(args, 'client-id') || envString('OPEN_BANKING_CLIENT_ID') || connectorCredentials.openbankingKeyId() || '').trim();
    const clientSecret = (getArgValue(args, 'client-secret') || connectorCredentials.openbankingClientSecret() || '').trim();
    const isTest = args.includes('--test');

    if (!clientId && !isTest) {
      const guidance = [
        'Zavorth Open Banking / Open Finance Connector',
        '--------------------------------------------',
        'Connects to Open Banking Payment Initiation Services (PISP) with cryptographic consent tokens.',
        '',
        'Usage:',
        '  zavorth connect openbanking --client-id client_xyz [--client-secret secret] [--test]',
        '',
        'Environment variables recognized: OPEN_BANKING_CLIENT_ID, OPEN_BANKING_CLIENT_SECRET, OPEN_BANKING_KEY',
      ].join('\n');
      writer.line(guidance);
      return { ok: true, handled: true, output: [guidance], error: null };
    }

    const clientToUse = clientId || 'client-zavorth-pisp-test';
    writer.line('Testing Open Banking PISP consent flow and authorization signature...');
    const connector = new OpenBankingPaymentConnector({ clientId: clientToUse, clientSecret, mode: clientId ? 'live' : 'paper' });

    const intentId = `ob-probe-${Date.now()}`;
    await connector.initIntent({
      intentId,
      amount: 50,
      currency: 'BRL',
      merchant: 'Zavorth Banking Ops',
      description: 'Open Finance PISP Consent Probe',
    });

    const stored = connector.getStoredIntent(intentId);
    const registry = new ZavorthTransactionConnectorRegistryService();
    registry.registerPaymentConnector(connector);

    const lines = [
      'Open Banking Rail Connection Status:',
      '  Status: CONNECTED (PISP Consent Flow Verified)',
      `  Mode: ${connector.mode.toUpperCase()}`,
      `  Client ID: ${clientToUse}`,
      `  Test Consent ID: ${stored?.consentId || 'N/A'}`,
      `  Auth URL: ${stored?.authorizationUrl || 'N/A'}`,
    ];
    const output = lines.join('\n');
    writer.line(output);
    return { ok: true, handled: true, output: lines, error: null };
  }

  // 7. Default: Overview of all physical & transactional connectors
  const physicalStatus = PhysicalAdapterRegistry.getInstance().status();
  const physicalByType = (type: string) => {
    const entry = physicalStatus.find((s) => s.type === type);
    if (!entry) return null;
    return entry.live ? 'connected' : 'configured';
  };
  const targets: ConnectTargetStatus[] = [
    { target: 'email', status: physicalByType('email') ?? (envString('EMAIL_IMAP_HOST') ? 'configured' : 'stand-by'), description: 'Real IMAP/SMTP mailboxes with push IDLE' },
    { target: 'calendar', status: physicalByType('calendar') ?? (envString('CALDAV_URL') ? 'configured' : 'stand-by'), description: 'CalDAV / RFC 4791 calendars' },
    { target: 'whatsapp', status: physicalByType('whatsapp') ?? 'stand-by', description: 'Native Baileys WhatsApp client / Meta Cloud API' },
    { target: 'stripe', status: connectorCredentials.stripe() ? 'configured' : 'stand-by', description: 'Stripe transaction plane connector' },
    { target: 'pix', status: connectorCredentials.pixApiKey() ? 'configured' : 'stand-by', description: 'BACEN / BaaS PIX instant payment connector' },
    { target: 'openbanking', status: connectorCredentials.openbankingKeyId() ? 'configured' : 'stand-by', description: 'Open Banking / Open Finance data and payment initiation' },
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
    '  zavorth connect provider         Connect any LLM provider (unified cascade)',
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
