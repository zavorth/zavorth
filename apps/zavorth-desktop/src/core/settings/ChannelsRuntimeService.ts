import { atom } from 'nanostores';
import { createDefaultTranslator } from '@zavorth/ui';
import { fetchGatewayHttpJson } from '@/core/gateway/gatewayHttpClient';
import { rendererLogger } from '../logging/rendererLogger.js';

const tChannels = createDefaultTranslator();

export type MessagingPlatformId =
  | 'telegram'
  | 'whatsapp'
  | 'discord'
  | 'slack'
  | 'instagram'
  | 'signal'
  | 'teams'
  | 'email'
  | 'imessage'
  | 'x'
  | 'twilio'
  | 'matrix'
  | 'google-chat'
  | 'mattermost'
  | 'line'
  | 'feishu'
  | 'twitch'
  | 'nextcloud-talk'
  | 'home-assistant'
  | 'ntfy'
  | 'irc'
  | 'qq'
  | 'zalo'
  | 'wecom'
  | 'weixin'
  | 'yuanbao'
  | 'sms'
  | 'voice-call'
  | 'synology-chat'
  | 'clickclack'
  | 'nostr'
  | 'a2a';

export interface MessagingChannelState {
  readonly id: MessagingPlatformId;
  readonly label: string;
  readonly enabled: boolean;
  readonly botHandle: string;
  readonly status: 'connected' | 'pairing' | 'disconnected';
}

export interface ChannelPairingRequest {
  readonly id: string;
  readonly platform: MessagingPlatformId;
  readonly senderLabel: string;
  readonly code: string;
  readonly requestedAt: string;
  readonly status: 'pending' | 'approved' | 'rejected';
}

export interface WebhookEndpointRecord {
  readonly id: string;
  readonly name: string;
  readonly url: string;
  readonly events: readonly string[];
  readonly enabled: boolean;
  readonly lastStatusCode?: number;
  readonly lastLatencyMs?: number;
  readonly lastDeliveredAt?: string;
}

const CHANNELS_STORAGE_KEY = 'zavorth.channels.hub.v1';
const WEBHOOKS_STORAGE_KEY = 'zavorth.webhooks.registry.v1';

const DEFAULT_CHANNELS: readonly MessagingChannelState[] = [
  { id: 'telegram', label: 'Telegram', enabled: false, botHandle: '', status: 'disconnected' },
  { id: 'whatsapp', label: 'WhatsApp', enabled: false, botHandle: '', status: 'disconnected' },
  { id: 'discord', label: 'Discord', enabled: false, botHandle: '', status: 'disconnected' },
  { id: 'slack', label: 'Slack', enabled: false, botHandle: '', status: 'disconnected' },
  { id: 'instagram', label: 'Instagram', enabled: false, botHandle: '', status: 'disconnected' },
  { id: 'signal', label: 'Signal', enabled: false, botHandle: '', status: 'disconnected' },
  { id: 'teams', label: 'Microsoft Teams', enabled: false, botHandle: '', status: 'disconnected' },
  { id: 'email', label: 'E-mail', enabled: false, botHandle: '', status: 'disconnected' },
  { id: 'imessage', label: 'iMessage', enabled: false, botHandle: '', status: 'disconnected' },
  { id: 'x', label: 'X (Twitter)', enabled: false, botHandle: '', status: 'disconnected' },
  { id: 'twilio', label: 'Twilio (Voz e SMS)', enabled: false, botHandle: '', status: 'disconnected' },
  { id: 'matrix', label: 'Matrix', enabled: false, botHandle: '', status: 'disconnected' },
  { id: 'google-chat', label: 'Google Chat', enabled: false, botHandle: '', status: 'disconnected' },
  { id: 'mattermost', label: 'Mattermost', enabled: false, botHandle: '', status: 'disconnected' },
  { id: 'line', label: 'LINE', enabled: false, botHandle: '', status: 'disconnected' },
  { id: 'feishu', label: 'Feishu / Lark', enabled: false, botHandle: '', status: 'disconnected' },
  { id: 'twitch', label: 'Twitch', enabled: false, botHandle: '', status: 'disconnected' },
  { id: 'nextcloud-talk', label: 'Nextcloud Talk', enabled: false, botHandle: '', status: 'disconnected' },
  { id: 'home-assistant', label: 'Home Assistant', enabled: false, botHandle: '', status: 'disconnected' },
  { id: 'ntfy', label: 'ntfy', enabled: false, botHandle: '', status: 'disconnected' },
  { id: 'irc', label: 'IRC', enabled: false, botHandle: '', status: 'disconnected' },
  { id: 'qq', label: 'QQ', enabled: false, botHandle: '', status: 'disconnected' },
  { id: 'zalo', label: 'Zalo', enabled: false, botHandle: '', status: 'disconnected' },
  { id: 'wecom', label: 'WeCom', enabled: false, botHandle: '', status: 'disconnected' },
  { id: 'weixin', label: 'Weixin / WeChat', enabled: false, botHandle: '', status: 'disconnected' },
  { id: 'yuanbao', label: 'Yuanbao', enabled: false, botHandle: '', status: 'disconnected' },
  { id: 'sms', label: 'SMS', enabled: false, botHandle: '', status: 'disconnected' },
  { id: 'voice-call', label: 'Chamada de Voz', enabled: false, botHandle: '', status: 'disconnected' },
  { id: 'synology-chat', label: 'Synology Chat', enabled: false, botHandle: '', status: 'disconnected' },
  { id: 'clickclack', label: 'ClickClack', enabled: false, botHandle: '', status: 'disconnected' },
  { id: 'nostr', label: 'Nostr', enabled: false, botHandle: '', status: 'disconnected' },
  { id: 'a2a', label: 'A2A (Agent-to-Agent)', enabled: false, botHandle: '', status: 'disconnected' },
];

function mergeStoredChannels(stored: readonly MessagingChannelState[]): readonly MessagingChannelState[] {
  const byId = new Map<string, MessagingChannelState>();
  for (const ch of stored) {
    byId.set(ch.id, ch);
  }
  return DEFAULT_CHANNELS.map((def) => {
    const prev = byId.get(def.id);
    return prev ? { ...def, enabled: prev.enabled, botHandle: prev.botHandle, status: prev.status } : def;
  });
}

function readStoredJson<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeStoredJson<T>(key: string, value: T): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(key, JSON.stringify(value));
    }
  } catch (err) {
    rendererLogger.warn(`[ChannelsRuntimeService] Failed to persist ${key}:`, err);
  }
}

export const messagingChannelsStore = atom<readonly MessagingChannelState[]>(
  mergeStoredChannels(readStoredJson<readonly MessagingChannelState[]>(CHANNELS_STORAGE_KEY, DEFAULT_CHANNELS)),
);

export const pairingQueueStore = atom<readonly ChannelPairingRequest[]>([]);

export const webhookEndpointsStore = atom<readonly WebhookEndpointRecord[]>(
  readStoredJson<readonly WebhookEndpointRecord[]>(WEBHOOKS_STORAGE_KEY, []),
);

export function toggleMessagingChannel(
  id: MessagingPlatformId,
  enabled: boolean,
): readonly MessagingChannelState[] {
  const next = messagingChannelsStore.get().map((ch) =>
    ch.id === id
      ? {
          ...ch,
          enabled,
          status: (enabled ? 'pairing' : 'disconnected') as MessagingChannelState['status'],
        }
      : ch,
  );
  messagingChannelsStore.set(next);
  writeStoredJson(CHANNELS_STORAGE_KEY, next);
  return next;
}

export function updateChannelBotHandle(
  id: MessagingPlatformId,
  botHandle: string,
): readonly MessagingChannelState[] {
  const clean = botHandle.trim().replace(/^@+/, '');
  const next = messagingChannelsStore.get().map((ch) =>
    ch.id === id ? { ...ch, botHandle: clean } : ch,
  );
  messagingChannelsStore.set(next);
  writeStoredJson(CHANNELS_STORAGE_KEY, next);
  return next;
}

/**
 * Fetches live configured/connected state of all backend channels from `GET /api/channels/status`.
 */
export async function syncChannelsStatusFromGateway(): Promise<readonly MessagingChannelState[]> {
  try {
    const res = await fetchGatewayHttpJson<{
      ok?: boolean;
      channels?: readonly {
        id: string;
        registered: boolean;
        configured: boolean;
        status: 'connected' | 'disconnected';
      }[];
    }>('/api/channels/status', { method: 'GET' });
    const payload = res.data;
    if (!res.ok || !payload?.ok || !Array.isArray(payload.channels)) {
      return messagingChannelsStore.get();
    }
    const statusById = new Map(payload.channels.map((ch) => [ch.id, ch]));
    const next = messagingChannelsStore.get().map((ch) => {
      const live = statusById.get(ch.id);
      if (!live) return ch;
      return {
        ...ch,
        enabled: live.configured ? true : ch.enabled,
        status: live.configured ? ('connected' as const) : ch.status,
      };
    });
    messagingChannelsStore.set(next);
    writeStoredJson(CHANNELS_STORAGE_KEY, next);
    return next;
  } catch {
    return messagingChannelsStore.get();
  }
}

/**
 * Persists channel configuration and activation state to the live backend runtime (`POST /api/channels/configure`).
 */
export async function configureChannelOnGateway(
  channelId: MessagingPlatformId,
  enabled: boolean,
  envVars?: Readonly<Record<string, string>>,
): Promise<{ readonly ok: boolean; readonly status: 'connected' | 'disconnected'; readonly error?: string }> {
  try {
    const res = await fetchGatewayHttpJson<{
      ok?: boolean;
      status?: 'connected' | 'disconnected';
      error?: string;
    }>('/api/channels/configure', {
      method: 'POST',
      body: JSON.stringify({ channelId, enabled, envVars: envVars ?? {} }),
    });
    const payload = res.data;
    const resolvedStatus: 'connected' | 'disconnected' =
      res.ok && payload?.ok && enabled ? 'connected' : 'disconnected';
    const next = messagingChannelsStore.get().map((ch) =>
      ch.id === channelId
        ? { ...ch, enabled, status: enabled ? resolvedStatus : ('disconnected' as const) }
        : ch,
    );
    messagingChannelsStore.set(next);
    writeStoredJson(CHANNELS_STORAGE_KEY, next);
    if (!res.ok || !payload?.ok) {
      return {
        ok: false,
        status: 'disconnected',
        error: payload?.error || res.error || 'Gateway local offline — credenciais salvas no cofre.',
      };
    }
    return { ok: true, status: resolvedStatus };
  } catch {
    const next = messagingChannelsStore.get().map((ch) =>
      ch.id === channelId
        ? { ...ch, enabled, status: enabled ? ('pairing' as const) : ('disconnected' as const) }
        : ch,
    );
    messagingChannelsStore.set(next);
    writeStoredJson(CHANNELS_STORAGE_KEY, next);
    return { ok: false, status: 'disconnected', error: 'Gateway local offline — credenciais salvas no cofre.' };
  }
}

export interface RealPairingChallengeResult {
  readonly ok: boolean;
  readonly code?: string;
  readonly deepLink?: string;
  readonly expiresAt?: number;
  readonly ttlSeconds?: number;
  readonly error?: string;
}

/**
 * Requests a real rotating WhatsApp pairing QR or phone pairing code from the Gateway.
 */
export async function requestWhatsAppPairingChallenge(
  mode: 'baileys-qr' | 'pairing-code',
  phoneNumber?: string,
): Promise<{
  readonly ok: boolean;
  readonly code?: string;
  readonly qrData?: string;
  readonly expiresAt?: number;
  readonly ttlSeconds?: number;
  readonly error?: string;
}> {
  if (mode === 'pairing-code' && !(phoneNumber ?? '').trim()) {
    return { ok: false, error: tChannels('channels.service.whatsappMissingPhone') };
  }
  try {
    const res = await fetchGatewayHttpJson<{
      ok?: boolean;
      code?: string;
      qrData?: string;
      expiresAt?: number;
      ttlSeconds?: number;
      error?: string;
    }>('/api/channels/whatsapp/qr', {
      method: 'POST',
      body: JSON.stringify({ mode, phoneNumber: phoneNumber?.trim() || undefined }),
    });
    const payload = res.data;
    if (!res.ok || !payload?.ok || !payload.code) {
      return {
        ok: false,
        error:
          payload?.error ||
          res.error ||
          tChannels('channels.service.whatsappConnectGateway'),
      };
    }
    return {
      ok: true,
      code: payload.code,
      qrData: payload.qrData || `zavorth:whatsapp:pair:${payload.code}`,
      expiresAt: payload.expiresAt ?? Date.now() + 60_000,
      ttlSeconds: payload.ttlSeconds ?? 60,
    };
  } catch {
    return {
      ok: false,
      error: tChannels('channels.service.whatsappGatewayOffline'),
    };
  }
}

/**
 * Requests a real short-lived (60s) rotating pairing code from the Zavorth Gateway
 * (`ZavorthChannelPairingService.issuePairingChallenge`). Never fabricates fake pending requests.
 */
export async function requestTelegramPairingChallenge(
  botHandle: string,
  ttlMs = 60_000,
): Promise<RealPairingChallengeResult> {
  const cleanHandle = botHandle.trim().replace(/^@+/, '').replace(/[^a-zA-Z0-9_]/g, '');
  if (!cleanHandle) {
    return { ok: false, error: tChannels('channels.service.telegramMissingHandle') };
  }

  try {
    const res = await fetchGatewayHttpJson<{
      ok?: boolean;
      code?: string;
      expiresAt?: number;
      ttlSeconds?: number;
      error?: string;
    }>('/api/channels/pairing/code', {
      method: 'POST',
      body: JSON.stringify({ ttlMs }),
    });

    const payload = res.data;
    if (!res.ok || !payload?.ok || !payload.code) {
      return {
        ok: false,
        error:
          payload?.error ||
          res.error ||
          tChannels('channels.service.telegramConnectGateway'),
      };
    }

    return {
      ok: true,
      code: payload.code,
      deepLink: `https://t.me/${cleanHandle}?start=pair_${payload.code}`,
      expiresAt: payload.expiresAt ?? Date.now() + ttlMs,
      ttlSeconds: payload.ttlSeconds ?? Math.round(ttlMs / 1000),
    };
  } catch {
    return {
      ok: false,
      error: tChannels('channels.service.telegramGatewayOffline'),
    };
  }
}

/** Polls real inbound pairing requests registered by the backend channel service. */
export async function fetchPendingPairingRequests(
  platform: MessagingPlatformId,
): Promise<readonly ChannelPairingRequest[]> {
  try {
    const res = await fetchGatewayHttpJson<{
      ok?: boolean;
      requests?: readonly {
        id: string;
        channelId: string;
        senderLabel: string;
        code: string;
        requestedAt: string;
        status: 'pending' | 'approved' | 'rejected';
      }[];
    }>(`/api/channels/pairing/pending?channelId=${encodeURIComponent(platform)}`, {
      method: 'GET',
    });

    const payload = res.data;
    if (!res.ok || !payload?.ok || !Array.isArray(payload.requests)) {
      return pairingQueueStore.get();
    }

    const mapped: readonly ChannelPairingRequest[] = payload.requests.map((item) => ({
      id: item.id,
      platform: (item.channelId as MessagingPlatformId) || platform,
      senderLabel: item.senderLabel,
      code: item.code,
      requestedAt: item.requestedAt,
      status: item.status,
    }));
    pairingQueueStore.set(mapped);
    return mapped;
  } catch {
    return pairingQueueStore.get();
  }
}

/** Sends an explicit approval/rejection decision to the real backend pairing service. */
export async function decidePairingRequestOnGateway(
  requestId: string,
  decision: 'approved' | 'rejected',
): Promise<boolean> {
  try {
    // The channel-pairing decision lives under the request-scoped path so it
    // cannot collide with the canonical DM-pairing route (/api/channels/pairing/decide).
    const res = await fetchGatewayHttpJson<{ ok?: boolean }>(
      `/api/channels/pairing/requests/${encodeURIComponent(requestId)}/decision`,
      {
        method: 'POST',
        body: JSON.stringify({ requestId, decision }),
      },
    );
    if (res?.ok) {
      decidePairingRequest(requestId, decision);
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

/** Generates a URL-safe pairing token and builds the Telegram start deep-link. */
export function generateTelegramPairingSession(botHandle: string): {
  readonly code: string;
  readonly deepLink: string;
} {
  const cleanHandle = (botHandle.trim().replace(/^@+/, '') || 'ZavorthBot').replace(/[^a-zA-Z0-9_]/g, '');
  const bytes = new Uint8Array(6);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  const code = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();
  const deepLink = `https://t.me/${cleanHandle}?start=pair_${code}`;

  const req: ChannelPairingRequest = {
    id: `pair-${code.toLowerCase()}`,
    platform: 'telegram',
    senderLabel: `@${cleanHandle}`,
    code,
    requestedAt: new Date().toISOString(),
    status: 'pending',
  };
  pairingQueueStore.set([req, ...pairingQueueStore.get().filter((r) => r.status === 'pending')].slice(0, 12));
  return { code, deepLink };
}

export function decidePairingRequest(
  requestId: string,
  decision: 'approved' | 'rejected',
): void {
  const nextQueue = pairingQueueStore.get().map((item) =>
    item.id === requestId ? { ...item, status: decision } : item,
  );
  pairingQueueStore.set(nextQueue);

  if (decision === 'approved') {
    const matched = nextQueue.find((item) => item.id === requestId);
    if (matched) {
      const nextChannels = messagingChannelsStore.get().map((ch) =>
        ch.id === matched.platform
          ? { ...ch, enabled: true, status: 'connected' as const }
          : ch,
      );
      messagingChannelsStore.set(nextChannels);
      writeStoredJson(CHANNELS_STORAGE_KEY, nextChannels);
    }
  }
}

export function registerWebhookEndpoint(input: {
  readonly name: string;
  readonly url: string;
  readonly events: readonly string[];
}): WebhookEndpointRecord | null {
  const name = input.name.trim();
  const url = input.url.trim();
  if (!name || !/^https?:\/\/.+/i.test(url)) return null;

  const record: WebhookEndpointRecord = {
    id: `wh-${Date.now().toString(36)}`,
    name,
    url,
    events: input.events.length > 0 ? input.events : ['session.completed'],
    enabled: true,
  };
  const next = [record, ...webhookEndpointsStore.get()];
  webhookEndpointsStore.set(next);
  writeStoredJson(WEBHOOKS_STORAGE_KEY, next);
  return record;
}

export function removeWebhookEndpoint(id: string): void {
  const next = webhookEndpointsStore.get().filter((item) => item.id !== id);
  webhookEndpointsStore.set(next);
  writeStoredJson(WEBHOOKS_STORAGE_KEY, next);
}

export async function dispatchWebhookTestPing(
  id: string,
): Promise<{ readonly ok: boolean; readonly statusCode: number; readonly latencyMs: number }> {
  const target = webhookEndpointsStore.get().find((item) => item.id === id);
  if (!target) return { ok: false, statusCode: 0, latencyMs: 0 };

  const started = typeof performance !== 'undefined' ? performance.now() : Date.now();
  let statusCode = 0;
  let ok = false;
  try {
    const response = await fetch(target.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Zavorth-Event': 'webhook.ping' },
      body: JSON.stringify({
        event: 'webhook.ping',
        source: 'zavorth-desktop',
        timestamp: new Date().toISOString(),
      }),
    });
    statusCode = response.status;
    ok = response.ok;
  } catch {
    statusCode = 0;
    ok = false;
  }

  const latencyMs = Math.max(
    1,
    Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - started),
  );
  const next = webhookEndpointsStore.get().map((item) =>
    item.id === id
      ? {
          ...item,
          lastStatusCode: statusCode,
          lastLatencyMs: latencyMs,
          lastDeliveredAt: new Date().toISOString(),
        }
      : item,
  );
  webhookEndpointsStore.set(next);
  writeStoredJson(WEBHOOKS_STORAGE_KEY, next);
  return { ok, statusCode, latencyMs };
}
