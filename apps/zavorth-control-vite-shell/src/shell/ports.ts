/**
 * Zavorth control shell — port contracts.
 *
 * Every I/O boundary behind an interface. No DOM, storage, clipboard,
 * gateway, theme, or clock access may be hardcoded in components.
 * Ported from OpenClaw patterns (dock-panel-layout localStorage,
 * markdown-mermaid theme/clipboard, sidebar-attention gateway) and
 * re-expressed as Zavorth-native dependency-inversion ports.
 */

export interface StoragePort {
  load(key: string): string | null;
  save(key: string, value: string): void;
  remove(key: string): void;
}

export interface ViewportPort {
  innerWidth(): number;
  innerHeight(): number;
}

export interface CssReservationPort {
  setBottomPx(px: number): void;
  setRightPx(px: number): void;
  clear(): void;
}

export interface ThemeTokens {
  readonly card: string;
  readonly text: string;
  readonly muted: string;
  readonly borderHover: string;
  readonly accent: string;
  readonly fontBody: string;
  readonly dark: boolean;
}

export interface ThemeTokensPort {
  getTokens(): ThemeTokens;
}

export interface I18nPort {
  translate(key: string, fallback: string): string;
}

export interface ClipboardPort {
  copy(text: string): Promise<boolean>;
}

export interface ClockPort {
  nowSec(): number;
}

export interface VisibilityPort {
  isVisible(): boolean;
  onChange(listener: () => void): () => void;
}

export interface MotionPreferencePort {
  prefersReducedMotion(): boolean;
}

export interface SoundPort {
  play(kind: 'success' | 'attention' | 'dismiss'): void;
}

export function createMemoryStoragePort(initial: Record<string, string> = {}): StoragePort {
  const store = new Map<string, string>(Object.entries(initial));
  return {
    load: (key: string): string | null => store.get(key) ?? null,
    save: (key: string, value: string): void => {
      store.set(key, value);
    },
    remove: (key: string): void => {
      store.delete(key);
    },
  };
}

export function createBrowserStoragePort(storage: globalThis.Storage): StoragePort {
  return {
    load: (key: string): string | null => {
      try {
        return storage.getItem(key);
      } catch {
        return null;
      }
    },
    save: (key: string, value: string): void => {
      try {
        storage.setItem(key, value);
      } catch {
        return;
      }
    },
    remove: (key: string): void => {
      try {
        storage.removeItem(key);
      } catch {
        return;
      }
    },
  };
}
