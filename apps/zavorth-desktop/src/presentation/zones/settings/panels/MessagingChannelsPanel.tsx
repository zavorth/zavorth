import React, { useEffect, useRef, useState } from 'react';
import { useStore } from '@nanostores/react';
import QRCode from 'qrcode';
import {
  IconBrandTelegram,
  IconCheck,
  IconCopy,
  IconKey,
  IconPlus,
  IconQrcode,
  IconSend,
  IconShieldCheck,
  IconTrash,
  IconWebhook,
  IconX,
} from '@tabler/icons-react';
import { Badge, BrandIcon, useTranslator, type MessageKey } from '@zavorth/ui';
import { setVaultSecret } from '@/core/settings/SecretsVaultClient';
import { syncGatewayConfigValue } from '@/core/settings/DomainRuntimeConsumers';
import {
  configureChannelOnGateway,
  decidePairingRequestOnGateway,
  dispatchWebhookTestPing,
  fetchPendingPairingRequests,
  messagingChannelsStore,
  pairingQueueStore,
  registerWebhookEndpoint,
  removeWebhookEndpoint,
  requestTelegramPairingChallenge,
  requestWhatsAppPairingChallenge,
  syncChannelsStatusFromGateway,
  updateChannelBotHandle,
  webhookEndpointsStore,
  type MessagingPlatformId,
} from '@/core/settings/ChannelsRuntimeService';

/**
 * Generates a real, camera-scannable ISO/IEC 18004 QR Code on an HTML canvas.
 */
const RealQrCanvas: React.FC<{ readonly payload: string; readonly ariaLabel: string }> = ({
  payload,
  ariaLabel,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !payload) return;
    void QRCode.toCanvas(canvas, payload, {
      width: 152,
      margin: 1,
      errorCorrectionLevel: 'M',
    }).catch(() => undefined);
  }, [payload]);

  return (
    <canvas
      ref={canvasRef}
      aria-label={ariaLabel}
      className="size-[152px] rounded-xl border border-zv-line/60 bg-white p-1.5 shrink-0 shadow-xs"
    />
  );
};

interface PlatformSetupGuide {
  readonly tokenEnvKey: string;
  readonly secondaryEnvKey?: string;
  readonly secondarySecretEnvKey?: string;
  readonly tokenLabelKey?: MessageKey;
  readonly tokenLabel?: string;
  readonly tokenPlaceholderKey?: MessageKey;
  readonly tokenPlaceholder?: string;
  readonly tokenIsPlainText?: boolean;
  readonly secondaryLabelKey?: MessageKey;
  readonly secondaryLabel?: string;
  readonly secondaryPlaceholderKey?: MessageKey;
  readonly secondaryPlaceholder?: string;
  readonly secondaryIsSecret?: boolean;
  readonly stepKeys?: readonly [MessageKey, MessageKey, MessageKey];
  readonly steps?: readonly string[];
}

const PLATFORM_GUIDES: Readonly<Record<MessagingPlatformId, PlatformSetupGuide>> = {
  telegram: {
    tokenEnvKey: 'env:TELEGRAM_BOT_TOKEN',
    tokenLabelKey: 'channels.guide.telegram.tokenLabel',
    tokenPlaceholderKey: 'channels.guide.telegram.tokenPlaceholder',
    secondaryLabelKey: 'channels.guide.telegram.secondaryLabel',
    secondaryPlaceholderKey: 'channels.guide.telegram.secondaryPlaceholder',
    stepKeys: [
      'channels.guide.telegram.step1',
      'channels.guide.telegram.step2',
      'channels.guide.telegram.step3',
    ],
  },
  whatsapp: {
    tokenEnvKey: 'env:WHATSAPP_ACCESS_TOKEN',
    secondaryEnvKey: 'env:WHATSAPP_PHONE_NUMBER_ID',
    tokenLabelKey: 'channels.guide.whatsapp.tokenLabel',
    tokenPlaceholderKey: 'channels.guide.whatsapp.tokenPlaceholder',
    secondaryLabelKey: 'channels.guide.whatsapp.secondaryLabel',
    secondaryPlaceholderKey: 'channels.guide.whatsapp.secondaryPlaceholder',
    stepKeys: [
      'channels.guide.whatsapp.step1',
      'channels.guide.whatsapp.step2',
      'channels.guide.whatsapp.step3',
    ],
  },
  discord: {
    tokenEnvKey: 'env:DISCORD_BOT_TOKEN',
    secondaryEnvKey: 'env:DISCORD_ALLOWED_GUILD_IDS',
    tokenLabelKey: 'channels.guide.discord.tokenLabel',
    tokenPlaceholderKey: 'channels.guide.discord.tokenPlaceholder',
    secondaryLabelKey: 'channels.guide.discord.secondaryLabel',
    secondaryPlaceholderKey: 'channels.guide.discord.secondaryPlaceholder',
    stepKeys: [
      'channels.guide.discord.step1',
      'channels.guide.discord.step2',
      'channels.guide.discord.step3',
    ],
  },
  slack: {
    tokenEnvKey: 'env:SLACK_BOT_TOKEN',
    secondarySecretEnvKey: 'env:SLACK_SIGNING_SECRET',
    tokenLabelKey: 'channels.guide.slack.tokenLabel',
    tokenPlaceholderKey: 'channels.guide.slack.tokenPlaceholder',
    secondaryLabelKey: 'channels.guide.slack.secondaryLabel',
    secondaryPlaceholderKey: 'channels.guide.slack.secondaryPlaceholder',
    secondaryIsSecret: true,
    stepKeys: [
      'channels.guide.slack.step1',
      'channels.guide.slack.step2',
      'channels.guide.slack.step3',
    ],
  },
  instagram: {
    tokenEnvKey: 'env:INSTAGRAM_ACCESS_TOKEN',
    secondaryEnvKey: 'env:INSTAGRAM_BUSINESS_ACCOUNT_ID',
    tokenLabelKey: 'channels.guide.instagram.tokenLabel',
    tokenPlaceholderKey: 'channels.guide.instagram.tokenPlaceholder',
    secondaryLabelKey: 'channels.guide.instagram.secondaryLabel',
    secondaryPlaceholderKey: 'channels.guide.instagram.secondaryPlaceholder',
    stepKeys: [
      'channels.guide.instagram.step1',
      'channels.guide.instagram.step2',
      'channels.guide.instagram.step3',
    ],
  },
  signal: {
    tokenEnvKey: 'env:SIGNAL_ACCOUNT_PHONE',
    secondaryEnvKey: 'env:SIGNAL_CLI_HTTP_URL',
    tokenLabelKey: 'channels.guide.signal.tokenLabel',
    tokenPlaceholderKey: 'channels.guide.signal.tokenPlaceholder',
    tokenIsPlainText: true,
    secondaryLabelKey: 'channels.guide.signal.secondaryLabel',
    secondaryPlaceholderKey: 'channels.guide.signal.secondaryPlaceholder',
    stepKeys: [
      'channels.guide.signal.step1',
      'channels.guide.signal.step2',
      'channels.guide.signal.step3',
    ],
  },
  teams: {
    tokenEnvKey: 'env:TEAMS_APP_PASSWORD',
    secondaryEnvKey: 'env:TEAMS_APP_ID',
    tokenLabelKey: 'channels.guide.teams.tokenLabel',
    tokenPlaceholderKey: 'channels.guide.teams.tokenPlaceholder',
    secondaryLabelKey: 'channels.guide.teams.secondaryLabel',
    secondaryPlaceholderKey: 'channels.guide.teams.secondaryPlaceholder',
    stepKeys: [
      'channels.guide.teams.step1',
      'channels.guide.teams.step2',
      'channels.guide.teams.step3',
    ],
  },
  email: {
    tokenEnvKey: 'env:EMAIL_PASSWORD',
    secondaryEnvKey: 'env:EMAIL_USERNAME',
    tokenLabelKey: 'channels.guide.email.tokenLabel',
    tokenPlaceholderKey: 'channels.guide.email.tokenPlaceholder',
    secondaryLabelKey: 'channels.guide.email.secondaryLabel',
    secondaryPlaceholderKey: 'channels.guide.email.secondaryPlaceholder',
    stepKeys: [
      'channels.guide.email.step1',
      'channels.guide.email.step2',
      'channels.guide.email.step3',
    ],
  },
  imessage: {
    tokenEnvKey: 'env:IMESSAGE_NODE_ID',
    secondaryEnvKey: 'env:IMESSAGE_ALLOWED_RECIPIENTS',
    tokenLabelKey: 'channels.guide.imessage.tokenLabel',
    tokenPlaceholderKey: 'channels.guide.imessage.tokenPlaceholder',
    tokenIsPlainText: true,
    secondaryLabelKey: 'channels.guide.imessage.secondaryLabel',
    secondaryPlaceholderKey: 'channels.guide.imessage.secondaryPlaceholder',
    stepKeys: [
      'channels.guide.imessage.step1',
      'channels.guide.imessage.step2',
      'channels.guide.imessage.step3',
    ],
  },
  x: {
    tokenEnvKey: 'env:X_BEARER_TOKEN',
    secondarySecretEnvKey: 'env:X_ACCESS_TOKEN',
    tokenLabelKey: 'channels.guide.x.tokenLabel',
    tokenPlaceholderKey: 'channels.guide.x.tokenPlaceholder',
    secondaryLabelKey: 'channels.guide.x.secondaryLabel',
    secondaryPlaceholderKey: 'channels.guide.x.secondaryPlaceholder',
    secondaryIsSecret: true,
    stepKeys: [
      'channels.guide.x.step1',
      'channels.guide.x.step2',
      'channels.guide.x.step3',
    ],
  },
  twilio: {
    tokenEnvKey: 'env:TWILIO_AUTH_TOKEN',
    secondaryEnvKey: 'env:TWILIO_ACCOUNT_SID',
    tokenLabelKey: 'channels.guide.twilio.tokenLabel',
    tokenPlaceholderKey: 'channels.guide.twilio.tokenPlaceholder',
    secondaryLabelKey: 'channels.guide.twilio.secondaryLabel',
    secondaryPlaceholderKey: 'channels.guide.twilio.secondaryPlaceholder',
    stepKeys: [
      'channels.guide.twilio.step1',
      'channels.guide.twilio.step2',
      'channels.guide.twilio.step3',
    ],
  },
  matrix: {
    tokenEnvKey: 'env:MATRIX_ACCESS_TOKEN',
    secondaryEnvKey: 'env:MATRIX_BASE_URL',
    tokenLabelKey: 'channels.guide.matrix.tokenLabel',
    tokenPlaceholderKey: 'channels.guide.matrix.tokenPlaceholder',
    secondaryLabelKey: 'channels.guide.matrix.secondaryLabel',
    secondaryPlaceholderKey: 'channels.guide.matrix.secondaryPlaceholder',
    stepKeys: [
      'channels.guide.matrix.step1',
      'channels.guide.matrix.step2',
      'channels.guide.matrix.step3',
    ],
  },
  'google-chat': {
    tokenEnvKey: 'env:GOOGLE_CHAT_WEBHOOK_URL',
    tokenLabelKey: 'channels.guide.googleChat.tokenLabel',
    tokenPlaceholderKey: 'channels.guide.googleChat.tokenPlaceholder',
    tokenIsPlainText: true,
    stepKeys: [
      'channels.guide.googleChat.step1',
      'channels.guide.googleChat.step2',
      'channels.guide.googleChat.step3',
    ],
  },
  mattermost: {
    tokenEnvKey: 'env:MATTERMOST_WEBHOOK_URL',
    tokenLabelKey: 'channels.guide.mattermost.tokenLabel',
    tokenPlaceholderKey: 'channels.guide.mattermost.tokenPlaceholder',
    tokenIsPlainText: true,
    stepKeys: [
      'channels.guide.mattermost.step1',
      'channels.guide.mattermost.step2',
      'channels.guide.mattermost.step3',
    ],
  },
  line: {
    tokenEnvKey: 'env:LINE_CHANNEL_ACCESS_TOKEN',
    tokenLabelKey: 'channels.guide.line.tokenLabel',
    tokenPlaceholderKey: 'channels.guide.line.tokenPlaceholder',
    stepKeys: [
      'channels.guide.line.step1',
      'channels.guide.line.step2',
      'channels.guide.line.step3',
    ],
  },
  feishu: {
    tokenEnvKey: 'env:FEISHU_WEBHOOK_URL',
    tokenLabelKey: 'channels.guide.feishu.tokenLabel',
    tokenPlaceholderKey: 'channels.guide.feishu.tokenPlaceholder',
    tokenIsPlainText: true,
    stepKeys: [
      'channels.guide.feishu.step1',
      'channels.guide.feishu.step2',
      'channels.guide.feishu.step3',
    ],
  },
  twitch: {
    tokenEnvKey: 'env:TWITCH_OAUTH_TOKEN',
    secondaryEnvKey: 'env:TWITCH_CHANNEL',
    tokenLabelKey: 'channels.guide.twitch.tokenLabel',
    tokenPlaceholderKey: 'channels.guide.twitch.tokenPlaceholder',
    secondaryLabelKey: 'channels.guide.twitch.secondaryLabel',
    secondaryPlaceholderKey: 'channels.guide.twitch.secondaryPlaceholder',
    stepKeys: [
      'channels.guide.twitch.step1',
      'channels.guide.twitch.step2',
      'channels.guide.twitch.step3',
    ],
  },
  'nextcloud-talk': {
    tokenEnvKey: 'env:NEXTCLOUD_TALK_WEBHOOK_URL',
    tokenLabelKey: 'channels.guide.nextcloudTalk.tokenLabel',
    tokenPlaceholderKey: 'channels.guide.nextcloudTalk.tokenPlaceholder',
    tokenIsPlainText: true,
    stepKeys: [
      'channels.guide.nextcloudTalk.step1',
      'channels.guide.nextcloudTalk.step2',
      'channels.guide.nextcloudTalk.step3',
    ],
  },
  'home-assistant': {
    tokenEnvKey: 'env:HOME_ASSISTANT_TOKEN',
    secondaryEnvKey: 'env:HOME_ASSISTANT_URL',
    tokenLabelKey: 'channels.guide.homeAssistant.tokenLabel',
    tokenPlaceholderKey: 'channels.guide.homeAssistant.tokenPlaceholder',
    secondaryLabelKey: 'channels.guide.homeAssistant.secondaryLabel',
    secondaryPlaceholderKey: 'channels.guide.homeAssistant.secondaryPlaceholder',
    stepKeys: [
      'channels.guide.homeAssistant.step1',
      'channels.guide.homeAssistant.step2',
      'channels.guide.homeAssistant.step3',
    ],
  },
  ntfy: {
    tokenEnvKey: 'env:NTFY_TOPIC_URL',
    tokenLabelKey: 'channels.guide.ntfy.tokenLabel',
    tokenPlaceholderKey: 'channels.guide.ntfy.tokenPlaceholder',
    tokenIsPlainText: true,
    stepKeys: [
      'channels.guide.ntfy.step1',
      'channels.guide.ntfy.step2',
      'channels.guide.ntfy.step3',
    ],
  },
  irc: {
    tokenEnvKey: 'env:IRC_SERVER',
    secondaryEnvKey: 'env:IRC_NICK',
    tokenLabel: 'IRC Server (host:port)',
    tokenPlaceholder: 'e.g. irc.libera.chat:6697',
    tokenIsPlainText: true,
    secondaryLabel: 'Nickname (Nick)',
    secondaryPlaceholder: 'e.g. zavorth-bot',
    steps: [
      'Enter the IRC server (host:port) and the assistant nickname.',
      'Save alongside to join the configured IRC channels.',
    ],
  },
  qq: {
    tokenEnvKey: 'env:QQ_WEBHOOK_URL',
    tokenLabel: 'QQ Webhook / Bridge URL',
    tokenPlaceholder: 'https://your-qq-bridge/webhook',
    tokenIsPlainText: true,
    steps: [
      'Configure your QQ bot or bridge and copy the webhook address.',
      'Paste alongside and save to integrate QQ groups and chats.',
    ],
  },
  zalo: {
    tokenEnvKey: 'env:ZALO_ACCESS_TOKEN',
    tokenLabel: 'Zalo OA Access Token',
    tokenPlaceholder: 'Paste the Access Token from your Zalo Official Account',
    steps: [
      'Generate an Access Token in the Zalo Official Account dashboard.',
      'Paste the token alongside and save to reply to Zalo messages.',
    ],
  },
  wecom: {
    tokenEnvKey: 'env:WECOM_WEBHOOK_URL',
    tokenLabel: 'WeCom Webhook URL',
    tokenPlaceholder: 'https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=...',
    tokenIsPlainText: true,
    steps: [
      'Add a group bot in WeCom (WeChat Work) and copy the webhook URL.',
      'Paste alongside and save to connect enterprise groups.',
    ],
  },
  weixin: {
    tokenEnvKey: 'env:WEIXIN_WEBHOOK_URL',
    tokenLabel: 'Weixin Bridge / Webhook URL',
    tokenPlaceholder: 'https://your-weixin-bridge/webhook',
    tokenIsPlainText: true,
    steps: [
      'Start your Weixin / WeChat connector and copy the webhook endpoint.',
      'Save alongside to enable sending and receiving messages.',
    ],
  },
  yuanbao: {
    tokenEnvKey: 'env:YUANBAO_WEBHOOK_URL',
    tokenLabel: 'Yuanbao Webhook URL',
    tokenPlaceholder: 'https://your-yuanbao-connector/webhook',
    tokenIsPlainText: true,
    steps: [
      'Copy the configured Yuanbao connector endpoint.',
      'Save alongside to activate the channel.',
    ],
  },
  sms: {
    tokenEnvKey: 'env:SMS_PROVIDER_TOKEN',
    tokenLabel: 'SMS Provider Token',
    tokenPlaceholder: 'Paste the API key from your SMS gateway',
    steps: [
      'Generate an API key from your SMS messaging provider.',
      'Save alongside to send and receive text messages.',
    ],
  },
  'voice-call': {
    tokenEnvKey: 'env:VOICE_CALL_WEBHOOK_URL',
    tokenLabel: 'Voice Call Endpoint',
    tokenPlaceholder: 'https://your-voice-gateway/webhook',
    tokenIsPlainText: true,
    steps: [
      'Configure your SIP gateway or telephony provider to point to Zavorth.',
      'Save alongside to handle real-time voice calls.',
    ],
  },
  'synology-chat': {
    tokenEnvKey: 'env:SYNOLOGY_CHAT_WEBHOOK_URL',
    tokenLabel: 'Synology Chat Webhook URL',
    tokenPlaceholder: 'https://your-nas:5001/webapi/entry.cgi?api=SYNO.Chat.External...',
    tokenIsPlainText: true,
    steps: [
      'In Synology Chat, open Integration -> Incoming Webhooks and copy the URL.',
      'Paste alongside and save to connect Zavorth to your NAS.',
    ],
  },
  clickclack: {
    tokenEnvKey: 'env:CLICKCLACK_WEBHOOK_URL',
    tokenLabel: 'ClickClack Webhook URL',
    tokenPlaceholder: 'https://your-clickclack/webhook',
    tokenIsPlainText: true,
    steps: [
      'Copy the webhook URL from your ClickClack workspace.',
      'Save alongside to enable the integration.',
    ],
  },
  nostr: {
    tokenEnvKey: 'env:NOSTR_PRIVATE_KEY',
    secondaryEnvKey: 'env:NOSTR_RELAYS',
    tokenLabel: 'Nostr Private Key (nsec / hex)',
    tokenPlaceholder: 'nsec1...',
    secondaryLabel: 'Nostr Relays (comma-separated)',
    secondaryPlaceholder: 'e.g. wss://relay.damus.io, wss://nos.lol',
    steps: [
      'Provide the Nostr bot key (stored only in the local vault) and desired relays.',
      'Save alongside to publish and reply to decentralized notes.',
    ],
  },
  a2a: {
    tokenEnvKey: 'env:A2A_INBOUND_TOKEN',
    secondaryEnvKey: 'env:A2A_ADVERTISED_URL',
    tokenLabel: 'A2A Authentication Token',
    tokenPlaceholder: 'Paste the shared Bearer Token for peer agents',
    secondaryLabel: 'Advertised URL (Agent Card)',
    secondaryPlaceholder: 'e.g. https://my-zavorth.local/a2a',
    steps: [
      'Set the authentication token and public URL of your A2A Agent Card.',
      'Save alongside to exchange tasks directly with other A2A-compatible agents.',
    ],
  },
};

export interface MessagingChannelsPanelProps {
  readonly initialTab?: 'messaging' | 'webhooks';
  readonly focusPlatform?: MessagingPlatformId;
}

export const MessagingChannelsPanel: React.FC<MessagingChannelsPanelProps> = ({
  initialTab = 'messaging',
  focusPlatform,
}) => {
  const t = useTranslator();
  const channels = useStore(messagingChannelsStore);
  const pairingQueue = useStore(pairingQueueStore);
  const webhooks = useStore(webhookEndpointsStore);

  const [tab, setTab] = useState<'messaging' | 'webhooks'>(initialTab);
  const [tokenDraft, setTokenDraft] = useState('');
  const [secondarySecretDraft, setSecondarySecretDraft] = useState('');
  const [savingCreds, setSavingCreds] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);

  // WhatsApp connection mode: QR (Baileys) | Pairing Code | Cloud API
  const [whatsappMode, setWhatsappMode] = useState<'baileys-qr' | 'pairing-code' | 'cloud-api'>(
    'baileys-qr',
  );
  const [whatsappPhone, setWhatsappPhone] = useState('');
  const [discordMode, setDiscordMode] = useState<'native' | 'bridge'>('native');
  const [instagramMode, setInstagramMode] = useState<'meta-messaging' | 'local'>('meta-messaging');

  // Shared 60s rotating pairing challenge state (Telegram & WhatsApp)
  const [pairingSession, setPairingSession] = useState<{
    readonly code: string;
    readonly qrPayload: string;
    readonly copyLink?: string;
    readonly expiresAt: number;
  } | null>(null);
  const [secondsLeft, setSecondsLeft] = useState<number>(0);
  const [pairingError, setPairingError] = useState<string | null>(null);
  const [pairingBusy, setPairingBusy] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const [whName, setWhName] = useState('');
  const [whUrl, setWhUrl] = useState('');
  const [whEvents, setWhEvents] = useState('session.completed, approval.requested');
  const [testingWhId, setTestingWhId] = useState<string | null>(null);

  const activePlatformId: MessagingPlatformId = focusPlatform ?? 'telegram';
  const activeChannel =
    channels.find((c) => c.id === activePlatformId) ?? channels[0]!;
  const guide = PLATFORM_GUIDES[activePlatformId];
  const isFocusedModal = Boolean(focusPlatform) || initialTab === 'webhooks';

  const handleSaveCredentials = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    const cleanToken = tokenDraft.trim();
    const isBridgeOrLocal =
      (activePlatformId === 'discord' && discordMode === 'bridge') ||
      (activePlatformId === 'instagram' && instagramMode === 'local');
    if (!cleanToken && !isBridgeOrLocal) {
      setSaveFeedback(t('channels.feedback.missingToken'));
      return;
    }
    setSavingCreds(true);
    setSaveFeedback(null);
    try {
      const envVars: Record<string, string> = {};
      let vaultOk = false;
      const bareTokenKey = guide.tokenEnvKey.replace(/^env:/, '');
      if (cleanToken) {
        const vaultRes = await setVaultSecret(guide.tokenEnvKey, cleanToken);
        vaultOk = vaultRes.ok;
        envVars[bareTokenKey] = cleanToken;
        if (activePlatformId === 'discord') {
          envVars.DISCORD_TOKEN = cleanToken;
        }
      }
      if (guide.secondarySecretEnvKey && secondarySecretDraft.trim()) {
        const cleanSec = secondarySecretDraft.trim();
        await setVaultSecret(guide.secondarySecretEnvKey, cleanSec);
        envVars[guide.secondarySecretEnvKey.replace(/^env:/, '')] = cleanSec;
      }
      if (guide.secondaryEnvKey && activeChannel.botHandle.trim()) {
        envVars[guide.secondaryEnvKey.replace(/^env:/, '')] = activeChannel.botHandle.trim();
      }
      if (activeChannel.botHandle.trim()) {
        await syncGatewayConfigValue(`channels.${activePlatformId}.handle`, activeChannel.botHandle);
      }
      if (activePlatformId === 'discord') {
        await syncGatewayConfigValue('channels.discord.mode', discordMode);
        if (discordMode === 'bridge') {
          envVars.DISCORD_BRIDGE_ENABLED = 'true';
        }
      }
      if (activePlatformId === 'whatsapp') {
        await syncGatewayConfigValue('channels.whatsapp.mode', whatsappMode);
        envVars.WHATSAPP_ENABLED = 'true';
        envVars.WHATSAPP_PROVIDER = whatsappMode === 'cloud-api' ? 'cloud-api' : 'baileys';
      }
      if (activePlatformId === 'instagram') {
        await syncGatewayConfigValue('channels.instagram.mode', instagramMode);
        envVars.INSTAGRAM_ENABLED = 'true';
        envVars.INSTAGRAM_PROVIDER = instagramMode;
      }

      const gwRes = await configureChannelOnGateway(activePlatformId, true, envVars);
      void syncChannelsStatusFromGateway();
      setTokenDraft('');
      setSecondarySecretDraft('');
      setSaveFeedback(
        gwRes.ok
          ? t('channels.feedback.savedConnected')
          : vaultOk
            ? t('channels.feedback.savedVaultOffline')
            : t('channels.feedback.savedProfileOffline'),
      );
    } finally {
      setSavingCreds(false);
    }
  };

  const handleToggleChannel = async (): Promise<void> => {
    const nextEnabled = !activeChannel.enabled;
    await configureChannelOnGateway(activePlatformId, nextEnabled);
    void syncChannelsStatusFromGateway();
  };

  const handleGenerateTelegramQr = async (): Promise<void> => {
    setPairingBusy(true);
    setPairingError(null);
    try {
      const res = await requestTelegramPairingChallenge(activeChannel.botHandle, 60_000);
      if (!res.ok || !res.code || !res.deepLink || !res.expiresAt) {
        setPairingSession(null);
        setSecondsLeft(0);
        setPairingError(res.error || t('channels.pairing.telegramFailed'));
        return;
      }
      setPairingSession({
        code: res.code,
        qrPayload: res.deepLink,
        copyLink: res.deepLink,
        expiresAt: res.expiresAt,
      });
      setSecondsLeft(res.ttlSeconds ?? 60);
      setCopiedLink(false);
    } finally {
      setPairingBusy(false);
    }
  };

  const handleGenerateWhatsAppPairing = async (): Promise<void> => {
    if (whatsappMode === 'cloud-api') return;
    setPairingBusy(true);
    setPairingError(null);
    try {
      const res = await requestWhatsAppPairingChallenge(whatsappMode, whatsappPhone);
      if (!res.ok || !res.code || !res.qrData || !res.expiresAt) {
        setPairingSession(null);
        setSecondsLeft(0);
        setPairingError(res.error || t('channels.pairing.whatsappFailed'));
        return;
      }
      setPairingSession({
        code: res.code,
        qrPayload: res.qrData,
        expiresAt: res.expiresAt,
      });
      setSecondsLeft(res.ttlSeconds ?? 60);
    } finally {
      setPairingBusy(false);
    }
  };

  // Auto-rotate QR/code every 60s + poll real pending requests from Gateway
  useEffect(() => {
    if (!pairingSession) return;
    if (activePlatformId !== 'telegram' && activePlatformId !== 'whatsapp') return;

    const countdown = window.setInterval(() => {
      const remaining = Math.max(0, Math.ceil((pairingSession.expiresAt - Date.now()) / 1000));
      setSecondsLeft(remaining);
      if (remaining === 0) {
        if (activePlatformId === 'telegram') {
          void handleGenerateTelegramQr();
        } else if (activePlatformId === 'whatsapp' && whatsappMode !== 'cloud-api') {
          void handleGenerateWhatsAppPairing();
        }
      }
    }, 1000);

    const poller = window.setInterval(() => {
      void fetchPendingPairingRequests(activePlatformId);
    }, 4000);

    void fetchPendingPairingRequests(activePlatformId);

    return () => {
      window.clearInterval(countdown);
      window.clearInterval(poller);
    };
  }, [pairingSession?.expiresAt, activePlatformId, whatsappMode, activeChannel.botHandle]);

  const handleCopyLink = async (): Promise<void> => {
    if (!pairingSession?.copyLink) return;
    try {
      await navigator.clipboard.writeText(pairingSession.copyLink);
      setCopiedLink(true);
    } catch {
      setCopiedLink(false);
    }
  };

  const handleAddWebhook = (event: React.FormEvent): void => {
    event.preventDefault();
    const events = whEvents
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);
    const created = registerWebhookEndpoint({ name: whName, url: whUrl, events });
    if (created) {
      setWhName('');
      setWhUrl('');
    }
  };

  const handlePingWebhook = async (id: string): Promise<void> => {
    setTestingWhId(id);
    try {
      await dispatchWebhookTestPing(id);
    } finally {
      setTestingWhId(null);
    }
  };

  const showCredentialsForm =
    activePlatformId !== 'whatsapp' || whatsappMode === 'cloud-api';

  return (
    <div className="space-y-5" data-testid="messaging-channels-panel">
      {!isFocusedModal && (
        <div
          role="tablist"
          className="inline-flex items-center gap-1 rounded-xl border border-zv-line/60 bg-zv-sunken/70 p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'messaging'}
            data-testid="channels-tab-messaging"
            onClick={() => setTab('messaging')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] font-medium transition-colors cursor-pointer ${
              tab === 'messaging'
                ? 'bg-zv-raised text-zv-primary shadow-2xs border border-zv-line/70'
                : 'text-zv-muted hover:text-zv-primary border border-transparent'
            }`}
          >
            <IconBrandTelegram size={13} />
            <span>{t('channels.tab.channels')}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'webhooks'}
            data-testid="channels-tab-webhooks"
            onClick={() => setTab('webhooks')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] font-medium transition-colors cursor-pointer ${
              tab === 'webhooks'
                ? 'bg-zv-raised text-zv-primary shadow-2xs border border-zv-line/70'
                : 'text-zv-muted hover:text-zv-primary border border-transparent'
            }`}
          >
            <IconWebhook size={13} />
            <span>{t('channels.tab.webhooks', { count: webhooks.length })}</span>
          </button>
        </div>
      )}

      {tab === 'messaging' && (
        <div
          className="grid grid-cols-1 lg:grid-cols-12 gap-5"
          data-testid="channels-messaging-section"
        >
          {/* Left Column: Simple Step-by-Step Guide (zero icon/title duplication when opened in modal) */}
          <div className="lg:col-span-5 rounded-2xl border border-zv-line/55 bg-zv-sunken/40 p-5 flex flex-col justify-between gap-4">
            <div className="space-y-4">
              {isFocusedModal ? (
                <div>
                  <h4 className="m-0 text-[13.5px] font-semibold text-zv-primary">
                    {t('channels.guide.heading')}
                  </h4>
                  <p className="m-0 text-[11.5px] text-zv-muted mt-0.5">
                    {t('channels.guide.subtitle')}
                  </p>
                </div>
              ) : (
                <div className="flex items-center gap-3">
                  <BrandIcon name={activeChannel.id} size={38} />
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h4 className="m-0 text-[14px] font-semibold text-zv-primary">
                        {activeChannel.label}
                      </h4>
                      <Badge
                        tone={
                          activeChannel.status === 'connected'
                            ? 'success'
                            : activeChannel.status === 'pairing'
                              ? 'warning'
                              : 'neutral'
                        }
                      >
                        {activeChannel.status === 'connected'
                          ? t('marketplace.connected')
                          : activeChannel.status === 'pairing'
                            ? t('channels.status.pairing')
                            : t('statusbar.state.disconnected')}
                      </Badge>
                    </div>
                    <p className="m-0 text-[11.5px] text-zv-muted mt-0.5">
                      {t('channels.guide.subtitle')}
                    </p>
                  </div>
                </div>
              )}

              <ol className="m-0 space-y-2.5 ps-4 list-decimal text-[12px] leading-relaxed text-zv-secondary">
                {(guide.stepKeys ? guide.stepKeys.map((k) => t(k)) : (guide.steps ?? [])).map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
            </div>

            <div className="flex items-center gap-2 rounded-xl border border-zv-line/45 bg-zv-canvas/55 px-3.5 py-2.5 text-[11.5px] text-zv-muted">
              <IconShieldCheck size={15} className="text-zv-accent shrink-0" />
              <span>{t('channels.guide.vaultNotice')}</span>
            </div>
          </div>

          {/* Right Column: Mode Selector + Real Credentials / Rotating QR */}
          <div className="lg:col-span-7 space-y-4">
            {/* WhatsApp 3-mode Switcher (Baileys QR | Pairing Code | Cloud API) */}
            {activePlatformId === 'whatsapp' && (
              <div
                className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-zv-line/60 bg-zv-sunken/70 p-1"
                data-testid="whatsapp-mode-switcher"
              >
                {(
                  [
                    { id: 'baileys-qr', labelKey: 'channels.whatsapp.modeQr' },
                    { id: 'pairing-code', labelKey: 'channels.whatsapp.modeCode' },
                    { id: 'cloud-api', labelKey: 'channels.whatsapp.modeCloudApi' },
                  ] as const
                ).map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => {
                      setWhatsappMode(mode.id);
                      setPairingSession(null);
                      setPairingError(null);
                    }}
                    data-testid={`whatsapp-mode-${mode.id}`}
                    className={`rounded-lg px-3 py-1.5 text-[12px] font-medium transition-colors cursor-pointer ${
                      whatsappMode === mode.id
                        ? 'bg-zv-raised text-zv-primary shadow-2xs border border-zv-line/70'
                        : 'text-zv-muted hover:text-zv-primary border border-transparent'
                    }`}
                  >
                    {t(mode.labelKey)}
                  </button>
                ))}
              </div>
            )}

            {/* Discord 2-mode Switcher (Native Bot | Local Bridge) */}
            {activePlatformId === 'discord' && (
              <div className="inline-flex items-center gap-1 rounded-xl border border-zv-line/60 bg-zv-sunken/70 p-1">
                {(
                  [
                    { id: 'native', labelKey: 'channels.discord.modeNative' },
                    { id: 'bridge', labelKey: 'channels.discord.modeBridge' },
                  ] as const
                ).map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => setDiscordMode(mode.id)}
                    className={`rounded-lg px-3 py-1.5 text-[12px] font-medium transition-colors cursor-pointer ${
                      discordMode === mode.id
                        ? 'bg-zv-raised text-zv-primary shadow-2xs border border-zv-line/70'
                        : 'text-zv-muted hover:text-zv-primary border border-transparent'
                    }`}
                  >
                    {t(mode.labelKey)}
                  </button>
                ))}
              </div>
            )}

            {/* WhatsApp QR Code / Phone Pairing Code Card */}
            {activePlatformId === 'whatsapp' && whatsappMode !== 'cloud-api' && (
              <div
                className="rounded-2xl border border-zv-line/55 bg-zv-raised/35 p-5 space-y-4"
                data-testid="whatsapp-baileys-card"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <IconQrcode size={16} className="text-zv-accent" />
                    <div>
                      <h4 className="m-0 text-[13px] font-semibold text-zv-primary">
                        {whatsappMode === 'baileys-qr'
                          ? t('channels.whatsapp.qrHeading')
                          : t('channels.whatsapp.codeHeading')}
                      </h4>
                      <p className="m-0 text-[11.5px] text-zv-muted">
                        {whatsappMode === 'baileys-qr'
                          ? t('channels.whatsapp.qrSubtitle')
                          : t('channels.whatsapp.codeSubtitle')}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={
                      pairingBusy ||
                      (whatsappMode === 'pairing-code' && !whatsappPhone.trim())
                    }
                    onClick={() => void handleGenerateWhatsAppPairing()}
                    data-testid="whatsapp-generate-pairing-btn"
                    className="inline-flex items-center gap-1.5 rounded-full bg-zv-accent-solid px-3.5 py-1.5 text-[12px] font-medium text-zv-canvas hover:opacity-90 disabled:opacity-45 cursor-pointer shadow-xs"
                  >
                    <IconQrcode size={13.5} />
                    <span>
                      {pairingBusy
                        ? t('channels.pairing.generating')
                        : pairingSession
                          ? t('channels.pairing.renewCode')
                          : whatsappMode === 'baileys-qr'
                            ? t('channels.pairing.generateQr')
                            : t('channels.pairing.generateCode')}
                    </span>
                  </button>
                </div>

                {whatsappMode === 'pairing-code' && (
                  <input
                    type="tel"
                    value={whatsappPhone}
                    onChange={(e) => setWhatsappPhone(e.target.value)}
                    placeholder={t('channels.whatsapp.phonePlaceholder')}
                    data-testid="whatsapp-phone-input"
                    className="w-full rounded-xl border border-zv-line/70 bg-zv-canvas px-3 py-2 text-[12px] text-zv-primary outline-none focus:border-zv-accent"
                  />
                )}

                {pairingError && (
                  <p className="m-0 rounded-xl border border-zv-line-warning bg-zv-warning-soft/30 px-3 py-2 text-[11.5px] text-zv-warning">
                    {pairingError}
                  </p>
                )}

                {pairingSession && (
                  <div
                    data-testid="whatsapp-pairing-session"
                    className="flex flex-wrap items-center gap-4 rounded-xl border border-zv-line/55 bg-zv-canvas/80 p-3.5"
                  >
                    {whatsappMode === 'baileys-qr' && (
                      <RealQrCanvas
                        payload={pairingSession.qrPayload}
                        ariaLabel={t('channels.qr.ariaLabel')}
                      />
                    )}
                    <div className="min-w-0 flex-1 space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[13px] font-semibold text-zv-primary">
                          {t('channels.pairing.codeLabel')}{' '}
                          <span className="font-mono text-zv-accent">{pairingSession.code}</span>
                        </span>
                        <Badge tone="neutral">
                          {t('channels.pairing.renewsIn', { seconds: secondsLeft })}
                        </Badge>
                      </div>
                      <p className="m-0 text-[11.5px] text-zv-muted">
                        {t('channels.whatsapp.waitingConfirm')}
                      </p>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Instagram 2-mode Switcher (Meta Messaging API | Local) */}
            {activePlatformId === 'instagram' && (
              <div
                className="inline-flex items-center gap-1 rounded-xl border border-zv-line/60 bg-zv-sunken/70 p-1"
                data-testid="instagram-mode-switcher"
              >
                {(
                  [
                    { id: 'meta-messaging', labelKey: 'channels.instagram.modeMeta' },
                    { id: 'local', labelKey: 'channels.instagram.modeLocal' },
                  ] as const
                ).map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => setInstagramMode(mode.id)}
                    className={`rounded-lg px-3 py-1.5 text-[11.5px] font-medium transition-colors cursor-pointer ${
                      instagramMode === mode.id
                        ? 'bg-zv-raised text-zv-primary shadow-2xs border border-zv-line/70'
                        : 'text-zv-muted hover:text-zv-primary border border-transparent'
                    }`}
                  >
                    {t(mode.labelKey)}
                  </button>
                ))}
              </div>
            )}

            {/* Credentials Form */}
            {showCredentialsForm && (
              <form
                onSubmit={(e) => void handleSaveCredentials(e)}
                className="rounded-2xl border border-zv-line/55 bg-zv-raised/35 p-5 space-y-3.5"
              >
                {!(activePlatformId === 'discord' && discordMode === 'bridge') &&
                  !(activePlatformId === 'instagram' && instagramMode === 'local') && (
                    <div className="space-y-1.5">
                      <label className="block text-[12px] font-medium text-zv-primary">
                        {guide.tokenLabelKey ? t(guide.tokenLabelKey) : (guide.tokenLabel ?? '')}
                      </label>
                      <div className="relative">
                        <IconKey
                          size={14}
                          className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-zv-muted"
                        />
                        <input
                          type={guide.tokenIsPlainText ? 'text' : 'password'}
                          value={tokenDraft}
                          onChange={(e) => setTokenDraft(e.target.value)}
                          placeholder={
                            guide.tokenPlaceholderKey
                              ? t(guide.tokenPlaceholderKey)
                              : (guide.tokenPlaceholder ?? '')
                          }
                          data-testid="channel-token-input"
                          className="w-full rounded-xl border border-zv-line/70 bg-zv-canvas pl-9 pr-3 py-2 font-mono text-[12px] text-zv-primary outline-none focus:border-zv-accent"
                        />
                      </div>
                    </div>
                  )}

                {(guide.secondaryLabelKey || guide.secondaryLabel) && (
                  <div className="space-y-1.5">
                    <label className="block text-[12px] font-medium text-zv-primary">
                      {guide.secondaryLabelKey
                        ? t(guide.secondaryLabelKey)
                        : (guide.secondaryLabel ?? '')}
                    </label>
                    <input
                      type={guide.secondaryIsSecret ? 'password' : 'text'}
                      value={guide.secondaryIsSecret ? secondarySecretDraft : activeChannel.botHandle}
                      onChange={(e) =>
                        guide.secondaryIsSecret
                          ? setSecondarySecretDraft(e.target.value)
                          : updateChannelBotHandle(activeChannel.id, e.target.value)
                      }
                      placeholder={
                        guide.secondaryPlaceholderKey
                          ? t(guide.secondaryPlaceholderKey)
                          : (guide.secondaryPlaceholder ?? '')
                      }
                      data-testid="channel-handle-input"
                      className="w-full rounded-xl border border-zv-line/70 bg-zv-canvas px-3 py-2 font-mono text-[12px] text-zv-primary outline-none focus:border-zv-accent"
                    />
                  </div>
                )}

                {saveFeedback && (
                  <p className="m-0 text-[11.5px] text-zv-success font-medium">{saveFeedback}</p>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => void handleToggleChannel()}
                    data-testid={`channel-toggle-${activeChannel.id}`}
                    className="rounded-full border border-zv-line/70 bg-zv-surface px-3.5 py-1.5 text-[12px] font-medium text-zv-secondary hover:text-zv-primary cursor-pointer"
                  >
                    {activeChannel.enabled
                      ? t('channels.actions.disable')
                      : t('channels.actions.enableLater')}
                  </button>
                  <button
                    type="submit"
                    disabled={savingCreds}
                    data-testid="channel-save-credentials-btn"
                    className="inline-flex items-center gap-1.5 rounded-full bg-zv-primary px-4 py-1.5 text-[12px] font-semibold text-zv-canvas hover:opacity-90 disabled:opacity-50 cursor-pointer"
                  >
                    <IconCheck size={13} />
                    <span>
                      {savingCreds
                        ? t('channels.actions.saving')
                        : t('channels.actions.saveAndConnect')}
                    </span>
                  </button>
                </div>
              </form>
            )}

            {/* Telegram 60s Rotating QR Card */}
            {activePlatformId === 'telegram' && (
              <div className="rounded-2xl border border-zv-line/55 bg-zv-raised/35 p-5 space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <IconQrcode size={16} className="text-zv-accent" />
                    <div>
                      <h4 className="m-0 text-[13px] font-semibold text-zv-primary">
                        {t('channels.telegram.qrHeading')}
                      </h4>
                      <p className="m-0 text-[11.5px] text-zv-muted">
                        {t('channels.telegram.qrSubtitle')}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={pairingBusy || !activeChannel.botHandle.trim()}
                    onClick={() => void handleGenerateTelegramQr()}
                    data-testid="telegram-generate-qr-btn"
                    className="inline-flex items-center gap-1.5 rounded-full bg-zv-accent-solid px-3.5 py-1.5 text-[12px] font-medium text-zv-canvas hover:opacity-90 active:scale-95 disabled:opacity-45 transition-all cursor-pointer shadow-xs"
                  >
                    <IconQrcode size={13.5} />
                    <span>
                      {pairingBusy
                        ? t('channels.pairing.generating')
                        : pairingSession
                          ? t('channels.pairing.renewQr')
                          : t('channels.pairing.generateQr')}
                    </span>
                  </button>
                </div>

                {!activeChannel.botHandle.trim() && (
                  <p className="m-0 text-[11.5px] text-zv-muted">
                    {t('channels.telegram.missingHandleHint')}
                  </p>
                )}

                {pairingError && (
                  <p
                    className="m-0 rounded-xl border border-zv-line-warning bg-zv-warning-soft/30 px-3 py-2 text-[11.5px] text-zv-warning"
                    data-testid="telegram-pairing-error"
                  >
                    {pairingError}
                  </p>
                )}

                {pairingSession && (
                  <div
                    data-testid="telegram-qr-session"
                    className="flex flex-wrap items-center gap-4 rounded-xl border border-zv-line/55 bg-zv-canvas/80 p-3.5"
                  >
                    <RealQrCanvas
                      payload={pairingSession.qrPayload}
                      ariaLabel={t('channels.qr.ariaLabel')}
                    />
                    <div className="min-w-0 flex-1 space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[12.5px] font-medium text-zv-primary">
                          {t('channels.pairing.codeLabel')}{' '}
                          <span className="font-mono text-zv-accent">{pairingSession.code}</span>
                        </span>
                        <Badge tone="neutral">
                          {t('channels.pairing.renewsIn', { seconds: secondsLeft })}
                        </Badge>
                      </div>
                      <p className="m-0 text-[11.5px] text-zv-muted">
                        {t('channels.telegram.waitingScan')}
                      </p>
                      <button
                        type="button"
                        onClick={() => void handleCopyLink()}
                        className="inline-flex items-center gap-1.5 rounded-full border border-zv-line/70 bg-zv-surface px-3 py-1 text-[11.5px] font-medium text-zv-primary hover:bg-zv-hover cursor-pointer"
                      >
                        {copiedLink ? <IconCheck size={12} /> : <IconCopy size={12} />}
                        <span>
                          {copiedLink
                            ? t('channels.telegram.linkCopied')
                            : t('channels.telegram.copyLink')}
                        </span>
                      </button>
                    </div>
                  </div>
                )}

                {pairingQueue.length > 0 && (
                  <div
                    className="space-y-2 pt-3 border-t border-zv-line/45"
                    data-testid="channels-pairing-queue"
                  >
                    <div className="text-[12px] font-medium text-zv-secondary">
                      {t('channels.pairing.requestsTitle')}
                    </div>
                    {pairingQueue.map((req) => (
                      <div
                        key={req.id}
                        data-testid={`pairing-row-${req.id}`}
                        className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-zv-line/45 bg-zv-canvas/65 px-3.5 py-2.5 text-[12px]"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="font-medium text-zv-primary">{req.senderLabel}</span>
                          <Badge
                            tone={
                              req.status === 'approved'
                                ? 'success'
                                : req.status === 'rejected'
                                  ? 'danger'
                                  : 'warning'
                            }
                          >
                            {req.status === 'approved'
                              ? t('marketplace.connected')
                              : req.status === 'rejected'
                                ? t('channels.pairing.rejected')
                                : t('channels.pairing.waiting')}
                          </Badge>
                        </div>
                        {req.status === 'pending' && (
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => void decidePairingRequestOnGateway(req.id, 'approved')}
                              data-testid={`pairing-approve-${req.id}`}
                              className="inline-flex items-center gap-1 rounded-full bg-zv-accent-solid px-3 py-1 text-[11.5px] font-medium text-zv-canvas hover:opacity-90 cursor-pointer"
                            >
                              <IconCheck size={11.5} />
                              <span>{t('action.approve')}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => void decidePairingRequestOnGateway(req.id, 'rejected')}
                              data-testid={`pairing-reject-${req.id}`}
                              className="inline-flex items-center gap-1 rounded-full border border-zv-line/70 px-3 py-1 text-[11.5px] text-zv-secondary hover:text-zv-danger cursor-pointer"
                            >
                              <IconX size={11.5} />
                              <span>{t('channels.pairing.reject')}</span>
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'webhooks' && (
        <div className="space-y-4" data-testid="channels-webhooks-section">
          <form onSubmit={handleAddWebhook} className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <input
              type="text"
              value={whName}
              onChange={(e) => setWhName(e.target.value)}
              placeholder={t('channels.webhooks.namePlaceholder')}
              data-testid="webhook-name-input"
              className="rounded-xl border border-zv-line/70 bg-zv-canvas px-3 py-2 text-[12px] text-zv-primary outline-none focus:border-zv-accent"
            />
            <input
              type="url"
              value={whUrl}
              onChange={(e) => setWhUrl(e.target.value)}
              placeholder="https://example.com/hooks/zavorth"
              data-testid="webhook-url-input"
              className="rounded-xl border border-zv-line/70 bg-zv-canvas px-3 py-2 text-[12px] font-mono text-zv-primary outline-none focus:border-zv-accent"
            />
            <input
              type="text"
              value={whEvents}
              onChange={(e) => setWhEvents(e.target.value)}
              placeholder="session.completed, approval.requested"
              className="rounded-xl border border-zv-line/70 bg-zv-canvas px-3 py-2 text-[12px] text-zv-primary outline-none focus:border-zv-accent"
            />
            <div className="flex justify-end">
              <button
                type="submit"
                data-testid="webhook-add-btn"
                className="inline-flex items-center gap-1.5 rounded-full bg-zv-primary px-4 py-1.5 text-[12px] font-medium text-zv-canvas hover:opacity-90 cursor-pointer"
              >
                <IconPlus size={13} />
                <span>{t('channels.webhooks.addBtn')}</span>
              </button>
            </div>
          </form>

          {webhooks.length === 0 ? (
            <div className="rounded-xl border border-dashed border-zv-line/60 bg-zv-sunken/30 px-4 py-6 text-center text-[12px] text-zv-muted">
              {t('channels.webhooks.empty')}
            </div>
          ) : (
            <div className="space-y-2">
              {webhooks.map((wh) => (
                <div
                  key={wh.id}
                  data-testid={`webhook-row-${wh.id}`}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zv-line/55 bg-zv-sunken/50 px-3.5 py-2.5"
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="text-[12.5px] font-medium text-zv-primary">{wh.name}</span>
                      {typeof wh.lastStatusCode === 'number' && (
                        <Badge
                          tone={
                            wh.lastStatusCode >= 200 && wh.lastStatusCode < 300 ? 'success' : 'danger'
                          }
                        >
                          HTTP {wh.lastStatusCode || 'ERR'} · {wh.lastLatencyMs}ms
                        </Badge>
                      )}
                    </div>
                    <div className="font-mono text-[11px] text-zv-muted truncate">{wh.url}</div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={testingWhId === wh.id}
                      onClick={() => void handlePingWebhook(wh.id)}
                      data-testid={`webhook-ping-${wh.id}`}
                      className="inline-flex items-center gap-1 rounded-full border border-zv-line/70 bg-zv-surface px-2.5 py-1 text-[11px] font-medium text-zv-primary hover:bg-zv-hover cursor-pointer disabled:opacity-50"
                    >
                      <IconSend size={11} />
                      <span>
                        {testingWhId === wh.id
                          ? t('channels.webhooks.testing')
                          : t('channels.webhooks.testPing')}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => removeWebhookEndpoint(wh.id)}
                      data-testid={`webhook-remove-${wh.id}`}
                      aria-label={t('channels.webhooks.removeAria')}
                      className="rounded-full p-1.5 text-zv-muted hover:bg-zv-hover hover:text-zv-danger cursor-pointer"
                    >
                      <IconTrash size={13} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
