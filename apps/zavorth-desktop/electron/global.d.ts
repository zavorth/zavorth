import type {
  FindInPageOptions,
  FindInPageResult,
  FindInPageStopAction,
  QuickEntryHostStatus,
} from './bridge/IpcContracts.js';

export interface IslandBridgeApi {
  getMode(): Promise<string>;
  setMode(mode: string): void;
  toggle(): void;
  updateRect(rect: { x: number; y: number; w: number; h: number }): void;
  sendState(payload: unknown): void;
  pushState?(payload: unknown): void;
  sendControl(payload: unknown): void;
  onState(cb: (payload: unknown) => void): () => void;
  onMode(cb: (mode: string) => void): () => void;
  onHover(cb: (hovered: boolean) => void): () => void;
  onControl(cb: (payload: unknown) => void): () => void;
  getHotkeys(): Promise<unknown>;
  setHotkey(action: string, accelerator: string | null): Promise<unknown>;
}

export interface QuickEntryBridgeApi {
  getSettings(): Promise<QuickEntryHostStatus>;
  setSettings(patch: { enabled?: boolean; shortcut?: string }): Promise<QuickEntryHostStatus>;
  submit(payload: { text: string; target: string }): void;
  dismiss(): void;
  pushState(payload: { connected: boolean; sessions: readonly { id: string; title: string }[] }): void;
  onState(cb: (payload: { connected: boolean; sessions: readonly { id: string; title: string }[] }) => void): () => void;
  onSubmit(cb: (payload: unknown) => void): () => void;
  onShown(cb: () => void): () => void;
}

export interface CompanionBridgeApi {
  summon(mode?: 'voice' | 'text'): Promise<unknown>;
  dismiss(): Promise<unknown>;
  toggle(): void;
  resize(dim: { width: number; height: number }): void;
  getState(): Promise<{ visible: boolean; bounds: { x: number; y: number; width: number; height: number } | null }>;
  dispatchPrompt(payload: { prompt: string; attachmentIds?: string[] }): Promise<unknown>;
  captureScreen(): Promise<unknown>;
  onEvent(cb: (payload: unknown) => void): () => void;
  onAction(cb: (payload: { prompt: string; attachmentIds?: string[] }) => void): () => void;
}

export interface PetOverlayBridgeApi {
  open(request: unknown): Promise<{ ok: boolean; bounds?: { x: number; y: number; width: number; height: number } }>;
  close(): Promise<{ ok: boolean }>;
  setBounds(bounds: { x: number; y: number; width: number; height: number }): void;
  setIgnoreMouse(ignore: boolean): void;
  setFocusable(focusable: boolean): void;
  pushState(payload: unknown): void;
  control(payload: unknown): void;
  onState(cb: (payload: unknown) => void): () => void;
  onControl(cb: (payload: unknown) => void): () => void;
}

export interface IntroRevealBridgeApi {
  open(payload?: { hideMain?: boolean }): Promise<{ ok: boolean }>;
  close(payload?: { showMain?: boolean }): Promise<{ ok: boolean }>;
  skip(): void;
  ready(): void;
  onSkip(cb: () => void): () => void;
  onClosed(cb: () => void): () => void;
}

export interface WakeIndicatorBridgeApi {
  getState(): Promise<'hidden' | 'detected' | 'capturing'>;
  setState(state: 'hidden' | 'detected' | 'capturing'): void;
  onState(cb: (state: 'hidden' | 'detected' | 'capturing') => void): () => void;
}

export interface VoiceBridgeApi {
  start?(): Promise<unknown>;
  stop?(): Promise<unknown>;
  toggle?(): Promise<unknown>;
  onCommand(cb: (command: 'start' | 'stop') => void): () => void;
  onEvent(cb: (event: unknown) => void): () => void;
  pushFrame(bytes: unknown): void;
  endCapture?(): void;
  readConsent?(): Promise<unknown>;
  grantConsent?(scope: string): Promise<unknown>;
}

interface ZavorthDesktopApi {
  readonly platform: string;
  readonly version: string;
  readonly skipIntro?: boolean;
  ipcInvoke(channel: string, ...args: unknown[]): Promise<unknown>;
  ipcSend(channel: string, ...args: unknown[]): Promise<void>;
  ipcOn(channel: string, listener: (...args: unknown[]) => void): () => void;
  ipcOff(channel: string, listener: (...args: unknown[]) => void): void;
  findInPage(text: string, options?: FindInPageOptions): Promise<number>;
  findNext(text?: string): Promise<number>;
  findPrevious(text?: string): Promise<number>;
  stopFindInPage(action?: FindInPageStopAction): Promise<void>;
  onFoundInPage(listener: (result: FindInPageResult) => void): () => void;
  readonly island?: IslandBridgeApi;
  readonly quickEntry?: QuickEntryBridgeApi;
  readonly companion?: CompanionBridgeApi;
  readonly petOverlay?: PetOverlayBridgeApi;
  readonly introReveal?: IntroRevealBridgeApi;
  readonly wakeIndicator?: WakeIndicatorBridgeApi;
  readonly voice?: VoiceBridgeApi;
  requestMicrophoneAccess?(): Promise<boolean>;
}

declare global {
  interface Window {
    zavorthDesktop?: ZavorthDesktopApi;
  }
}
