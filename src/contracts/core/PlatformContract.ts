export const PLATFORM_KEYS = [
  'telegram',
  'discord',
  'whatsapp',
  'instagram',
  'slack',
  'signal',
  'imessage',
  'teams',
  'email',
  'matrix',
  'feishu',
  'google-chat',
  'irc',
  'zalo',
  'wecom',
  'weixin',
  'yuanbao',
  'sms',
  'home-assistant',
  'voice-call',
  'google-meet',
  'line',
  'twitch',
  'qq',
  'nextcloud-talk',
  'mattermost',
  'synology-chat',
  'clickclack',
  'nostr',
  'a2a',
  'ntfy',
  'x',
  'twilio',
] as const;
export const MESSAGE_CHANNELS = [
  ...PLATFORM_KEYS,
  'web',
  'cli',
  'api',
] as const;
export const TASK_SOURCES = [
  ...PLATFORM_KEYS,
  'web',
  'cli',
  'api',
  'system',
  'bridge',
] as const;

export type PlatformKey = (typeof PLATFORM_KEYS)[number] | (string & {});
export type MessageChannel = (typeof MESSAGE_CHANNELS)[number] | (string & {});
export type TaskSource = (typeof TASK_SOURCES)[number] | (string & {});

export type PlatformReadiness = 'ready' | 'partial' | 'planned' | 'disabled';
export type PlatformImplementationState = 'full' | 'partial' | 'local' | 'planned';
export type PlatformTransport = 'native' | 'webhook' | 'local' | 'local' | 'bridge' | 'virtual' | 'planned';

export interface PlatformCapability {
  platform: PlatformKey;
  implementationState: PlatformImplementationState;
  readiness: PlatformReadiness;
  configured: boolean;
  transport: PlatformTransport;
  envKeys: string[];
  notes: string[];
}

export interface PlatformGatewayContract {
  readonly platform: MessageChannel;
  readonly supportsRoleAwareBroadcast?: boolean;
  resolveBroadcastRecipients?(roles?: string[]): Promise<string[]> | string[];
  getIdentityHints?(): { linkedBy: string; verificationMethod: string };
  start?(): Promise<void> | void;
  stop?(): Promise<void> | void;
  broadcast?(message: string, roles?: string[]): Promise<void>;
}

export type PlatformIdentityHints = {
  linkedBy: string;
  verificationMethod: string;
};

export interface LiveChannelGatewayContract extends PlatformGatewayContract {
  isStarted?(): boolean;
  getIdentityHints?(): PlatformIdentityHints;
  readStatus?(): Record<string, unknown> | null;
}

export interface LiveChannelBroadcastGatewayContract extends LiveChannelGatewayContract {
  readonly supportsRoleAwareBroadcast?: boolean;
  resolveBroadcastRecipients?(roles?: string[]): Promise<string[]> | string[];
  broadcast?(message: string, roles?: string[]): Promise<void>;
}

export interface PlatformTextMessage {
  platform: MessageChannel;
  userId: string;
  chatId: string;
  isGroup: boolean;
  rawText: string;
}

const dynamicPlatformKeys = new Set<string>();
let dynamicPlatformKeyValidator: ((value: string) => boolean) | null = null;

export function registerDynamicPlatformKey(key: string): void {
  if (typeof key === 'string' && key.trim()) {
    dynamicPlatformKeys.add(key.trim().toLowerCase());
  }
}

export function unregisterDynamicPlatformKey(key: string): void {
  if (typeof key === 'string') {
    dynamicPlatformKeys.delete(key.trim().toLowerCase());
  }
}

export function clearDynamicPlatformKeys(): void {
  dynamicPlatformKeys.clear();
}

export function getAllPlatformKeys(): string[] {
  return Array.from(new Set([...PLATFORM_KEYS, ...dynamicPlatformKeys]));
}

export function setDynamicPlatformKeyValidator(validator: ((value: string) => boolean) | null): void {
  dynamicPlatformKeyValidator = validator;
}

export function isPlatformKey(value: string): value is PlatformKey {
  const normalized = String(value || '').trim().toLowerCase();
  if (PLATFORM_KEYS.includes(normalized as (typeof PLATFORM_KEYS)[number])) {
    return true;
  }
  if (dynamicPlatformKeys.has(normalized)) {
    return true;
  }
  if (dynamicPlatformKeyValidator && dynamicPlatformKeyValidator(normalized)) {
    return true;
  }
  return false;
}

export function normalizePlatformKey(value: string): PlatformKey | null {
  const normalized = String(value || '').trim().toLowerCase();
  return isPlatformKey(normalized) ? (normalized as PlatformKey) : null;
}

export function isMessageChannel(value: string): value is MessageChannel {
  const normalized = String(value || '').trim().toLowerCase();
  if (MESSAGE_CHANNELS.includes(normalized as (typeof MESSAGE_CHANNELS)[number])) {
    return true;
  }
  return isPlatformKey(normalized);
}

export function normalizeMessageChannel(value: string): MessageChannel | null {
  const normalized = String(value || '').trim().toLowerCase();
  return isMessageChannel(normalized) ? (normalized as MessageChannel) : null;
}

export function isTaskSource(value: string): value is TaskSource {
  const normalized = String(value || '').trim().toLowerCase();
  if (TASK_SOURCES.includes(normalized as (typeof TASK_SOURCES)[number])) {
    return true;
  }
  return isPlatformKey(normalized);
}

export function normalizeTaskSource(value: string): TaskSource | null {
  const normalized = String(value || '').trim().toLowerCase();
  return isTaskSource(normalized) ? (normalized as TaskSource) : null;
}
