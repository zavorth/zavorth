import { atom } from 'nanostores';
import { fetchGatewayHttpJson } from '@/core/gateway/gatewayHttpClient';
import { rendererLogger } from '../logging/rendererLogger.js';

export type ChatDensityLook = 'comfortable' | 'left' | 'bubbles' | 'compact';
export type BubbleTone = 'light' | 'strong';
export type ChatTextSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';
export type BotLookMode = 'face' | 'orb';
export type LayoutSkinId = 'classic' | 'compact-rail' | 'floating-pill';
export type ChatWallpaperPreset = 'none' | 'sky' | 'warm-paper' | 'midnight-mesh' | 'custom';

export interface ChatLookPreferences {
  readonly channelStyle: ChatDensityLook;
  readonly dmStyle: ChatDensityLook;
  readonly bubbleTone: BubbleTone;
  readonly textSize: ChatTextSize;
  readonly botLook: BotLookMode;
  readonly layoutSkin: LayoutSkinId;
  readonly wallpaper: ChatWallpaperPreset;
  readonly customWallpaperUrl?: string;
}

const STORAGE_KEY = 'zavorth.chatLook.preferences.v1';

export const DEFAULT_CHAT_LOOK: ChatLookPreferences = {
  channelStyle: 'comfortable',
  dmStyle: 'bubbles',
  bubbleTone: 'light',
  textSize: 'md',
  botLook: 'face',
  layoutSkin: 'classic',
  wallpaper: 'none',
};

function readLocalPrefs(): ChatLookPreferences {
  if (typeof window === 'undefined') return DEFAULT_CHAT_LOOK;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_CHAT_LOOK;
    return { ...DEFAULT_CHAT_LOOK, ...(JSON.parse(raw) as Partial<ChatLookPreferences>) };
  } catch {
    return DEFAULT_CHAT_LOOK;
  }
}

function applyPrefsToDom(prefs: ChatLookPreferences): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.setAttribute('data-zv-text-size', prefs.textSize);
  root.setAttribute('data-zv-bubble-tone', prefs.bubbleTone);
  root.setAttribute('data-zv-layout-skin', prefs.layoutSkin);
  root.setAttribute('data-zv-bot-look', prefs.botLook);
  root.setAttribute('data-zv-wallpaper', prefs.wallpaper);
}

export const chatLookStore = atom<ChatLookPreferences>(readLocalPrefs());
applyPrefsToDom(chatLookStore.get());

export async function loadSyncedChatLook(): Promise<void> {
  const res = await fetchGatewayHttpJson<{
    readonly ok?: boolean;
    readonly preferences?: Partial<ChatLookPreferences>;
  }>('/api/appearance/preferences');
  if (res.ok && res.data?.preferences && Object.keys(res.data.preferences).length > 0) {
    const merged: ChatLookPreferences = { ...DEFAULT_CHAT_LOOK, ...res.data.preferences };
    chatLookStore.set(merged);
    applyPrefsToDom(merged);
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
      } catch (error) { rendererLogger.warn('[chat-look] failed to persist preferences', error); }
    }
  }
}

export async function updateChatLook(patch: Partial<ChatLookPreferences>): Promise<void> {
  const next: ChatLookPreferences = { ...chatLookStore.get(), ...patch };
  chatLookStore.set(next);
  applyPrefsToDom(next);
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch (error) { rendererLogger.warn('[chat-look] failed to persist preferences', error); }
  }
  await fetchGatewayHttpJson('/api/appearance/preferences', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(next),
  }).catch(() => undefined);
}
