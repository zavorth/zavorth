/**
 * Zavorth control shell — integration wiring.
 *
 * Single entry point that installs the app context and mounts Phase 1+
 * components into the existing shell DOM. Additive only: creates its own
 * host nodes, never rewrites existing sectors. Safe to call once from
 * initControlApp; returns null when the expected shell DOM is absent.
 */

import { bindDockPanel, createDocumentReservationPort, createWindowViewportPort } from '../components/dock/dock-layout.element.js';
import { DockLayoutController } from '../components/dock/dock-layout-controller.js';
import { DockLayoutStore } from '../components/dock/dock-layout-store.js';
import { enhanceRawConfigEditor } from '../components/dynamic-form/structured-config-editor.js';
import { attachFeedTrimmer } from '../components/chat/transcript-virtualizer.js';
import { openImageLightbox } from '../components/media/image-lightbox.element.js';
import { mountIsolatedTerminal } from '../components/terminal/isolated-terminal.element.js';
import { createHttpPtyTransport } from '../components/terminal/http-pty.transport.js';
import { mountZavorthNotificationInbox } from '../components/inbox/notification-inbox.element.js';
import { createLazyMermaidRenderer } from '../components/markdown/diagram-renderer.port.js';
import { enhanceMermaidDiagrams } from '../components/markdown/mermaid-enhancer.js';
import { installZavorthAppContext } from './app-providers.js';
import { createShellAppContext, createSectorNavigationAdapter, type ApprovalDecider, type PendingApprovalsReader } from './adapters.js';
import { createShellI18nPort } from './locales/index.js';
import { createBrowserStoragePort, createMemoryStoragePort, type ClipboardPort, type ClockPort, type MotionPreferencePort, type SoundPort, type ThemeTokensPort, type VisibilityPort } from './ports.js';

export interface ShellIntegrationDeps {
  readonly readPendingApprovals: PendingApprovalsReader;
  readonly decideApproval: ApprovalDecider['decide'];
}

export interface ShellIntegrationHandle {
  refreshInbox(): Promise<void>;
  destroy(): void;
}

const INBOX_HOST_ID = 'zv-notification-inbox-host';
const MASCOT_HOST_ID = 'zv-brand-mascot-host';
const PET_HOST_ID = 'zv-companion-pet-host';

export function createShellClockPort(): ClockPort {
  return {
    nowSec: (): number => {
      try {
        return performance.now() / 1000;
      } catch {
        return Date.now() / 1000;
      }
    },
  };
}

export function createShellVisibilityPort(): VisibilityPort {
  return {
    isVisible: (): boolean => {
      try {
        return document.visibilityState === 'visible';
      } catch {
        return true;
      }
    },
    onChange: (listener: () => void): (() => void) => {
      const handler = (): void => listener();
      document.addEventListener('visibilitychange', handler);
      return (): void => document.removeEventListener('visibilitychange', handler);
    },
  };
}

export function createShellMotionPort(): MotionPreferencePort {
  return {
    prefersReducedMotion: (): boolean => {
      try {
        return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      } catch {
        return false;
      }
    },
  };
}

export function createShellSoundPort(): SoundPort {
  let context: AudioContext | null = null;
  return {
    play: (kind: 'success' | 'attention' | 'dismiss'): void => {
      try {
        if (!context) context = new AudioContext();
        if (context.state === 'suspended') void context.resume().catch(() => undefined);
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        oscillator.type = 'sine';
        oscillator.frequency.value = kind === 'success' ? 880 : kind === 'attention' ? 660 : 440;
        gain.gain.value = 0.04;
        oscillator.connect(gain);
        gain.connect(context.destination);
        oscillator.start();
        gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + 0.25);
        oscillator.stop(context.currentTime + 0.3);
      } catch {
        return;
      }
    },
  };
}

export type CompanionStatus = 'idle' | 'busy' | 'offline';

export interface CompanionStatusProvider {
  readStatus(): CompanionStatus;
  subscribe(listener: (status: CompanionStatus) => void): () => void;
}

export function createShellCompanionStatusProvider(): CompanionStatusProvider {
  const listeners = new Set<(status: 'idle' | 'busy' | 'offline') => void>();
  const read = (): 'idle' | 'busy' | 'offline' => {
    try {
      const pending = document.querySelectorAll('#trust-pending-rail [data-approval-id]').length;
      return pending > 0 ? 'busy' : 'idle';
    } catch {
      return 'idle';
    }
  };
  const rail = document.getElementById('trust-pending-rail');
  if (rail && typeof MutationObserver !== 'undefined') {
    const observer = new MutationObserver(() => {
      const status = read();
      for (const listener of Array.from(listeners)) {
        try {
          listener(status);
        } catch {
          continue;
        }
      }
    });
    try {
      observer.observe(rail, { childList: true, subtree: true, characterData: true });
    } catch {
      observer.disconnect();
    }
  }
  return {
    readStatus: read,
    subscribe: (listener: (status: 'idle' | 'busy' | 'offline') => void): (() => void) => {
      listeners.add(listener);
      return (): void => {
        listeners.delete(listener);
      };
    },
  };
}

export function createShellClipboardPort(): ClipboardPort {
  return {
    copy: async (text: string): Promise<boolean> => {
      try {
        await window.navigator.clipboard.writeText(text);
        return true;
      } catch {
        try {
          const area = document.createElement('textarea');
          area.value = text;
          document.body.appendChild(area);
          area.select();
          const ok = document.execCommand('copy');
          area.remove();
          return ok;
        } catch {
          return false;
        }
      }
    },
  };
}

export function createShellThemePort(): ThemeTokensPort {
  return {
    getTokens: () => {
      const computed = window.getComputedStyle(document.documentElement);
      const read = (name: string, fallback: string): string => {
        const value = computed.getPropertyValue(name).trim();
        return value.length > 0 ? value : fallback;
      };
      const mode = document.documentElement.dataset['themeMode'] ?? '';
      const dark = mode ? mode.toLowerCase() !== 'light' : window.matchMedia('(prefers-color-scheme: dark)').matches;
      return {
        card: read('--card', dark ? '#111827' : '#ffffff'),
        text: read('--text', dark ? '#f9fafb' : '#111827'),
        muted: read('--muted', dark ? '#9ca3af' : '#6b7280'),
        borderHover: read('--border-hover', dark ? '#374151' : '#d1d5db'),
        accent: read('--accent', '#00ffaa'),
        fontBody: read('--font-body', 'system-ui, sans-serif'),
        dark,
      };
    },
  };
}

export function installZavorthShellIntegrations(deps: ShellIntegrationDeps): ShellIntegrationHandle | null {
  const trustRail = document.getElementById('trust-rail');
  if (!trustRail) return null;

  installZavorthAppContext(
    createShellAppContext({
      reader: deps.readPendingApprovals,
      decider: { decide: deps.decideApproval },
      navigation: createSectorNavigationAdapter(document),
    }),
  );

  const i18n = createShellI18nPort();
  let storage;
  try {
    storage = createBrowserStoragePort(window.localStorage);
  } catch {
    storage = undefined;
  }

  let host = document.getElementById(INBOX_HOST_ID);
  if (!host) {
    host = document.createElement('section');
    host.id = INBOX_HOST_ID;
    host.setAttribute('aria-label', 'Notifications');
    trustRail.prepend(host);
  }

  const node = mountZavorthNotificationInbox(host, { i18n, storage });
  const cleanups: Array<() => void> = [];

  try {
    const dockStorage = storage ?? createMemoryStoragePort();
    const dockStore = new DockLayoutStore(dockStorage, createWindowViewportPort());
    const dockController = new DockLayoutController(dockStore, createDocumentReservationPort());
    dockController.initialize();
    const telemetry = dockStore.read().panels['telemetry'];
    if (telemetry.placement === 'bottom' && telemetry.sizePx === null) {
      dockStore.setPlacement('telemetry', 'right');
    }
    const dockBinding = bindDockPanel(trustRail, 'telemetry', dockStore, dockController);
    cleanups.push(() => dockBinding.destroy());
  } catch {
    // Dock binding is progressive enhancement; the inbox works without it.
  }

  try {
    const feed = document.getElementById('neural-feed');
    if (feed) {
      const stopEnhancing = enhanceMermaidDiagrams(feed, {
        renderer: createLazyMermaidRenderer(),
        theme: createShellThemePort(),
        i18n,
        clipboard: createShellClipboardPort(),
      });
      cleanups.push(stopEnhancing);
      cleanups.push(attachFeedTrimmer(feed));
      const onFeedClick = (event: Event): void => {
        const target = event.target instanceof Element
          ? event.target.closest('.zv-diagram svg, .zv-feed-image')
          : null;
        if (!target) return;
        const image = target instanceof SVGElement
          ? target.querySelector('image')
          : target instanceof HTMLImageElement
            ? target
            : null;
        const href = image?.getAttribute('href') ?? image?.getAttribute('xlink:href') ?? (image as HTMLImageElement | null)?.src ?? null;
        if (typeof href === 'string' && href.startsWith('blob:')) {
          openImageLightbox(document.body, { imageUrl: href, i18n });
        }
      };
      feed.addEventListener('click', onFeedClick);
      cleanups.push(() => feed.removeEventListener('click', onFeedClick));
    }
  } catch {
    // Diagram enhancement is progressive enhancement; chat works without it.
  }

  try {
    const sector = document.getElementById('sector-terminal');
    if (sector && !document.getElementById('zv-terminal-host')) {
      const host = document.createElement('div');
      host.id = 'zv-terminal-host';
      host.className = 'zv-terminal-slot';
      sector.appendChild(host);
      mountIsolatedTerminal(host, {
        transport: createHttpPtyTransport({
          workspaceId: 'default',
          readAuthHeaders: () => {
            const token = sessionStorage.getItem('zavorth.zavorthControl.webToken');
            const headers: Record<string, string> = {};
            if (token) headers['X-Zavorth-Token'] = token;
            return headers;
          },
        }),
        i18n,
      });
    }
  } catch {
    // Governed terminal is progressive enhancement; the sector works without it.
  }

  const pendingRail = document.getElementById('trust-pending-rail');
  if (pendingRail && typeof MutationObserver !== 'undefined') {
    const observer = new MutationObserver(() => {
      void node.refresh().catch(() => undefined);
    });
    try {
      observer.observe(pendingRail, { childList: true, subtree: true, characterData: true });
      cleanups.push(() => observer.disconnect());
    } catch {
      observer.disconnect();
    }
  }

  const onLocaleChange = (): void => {
    void node.refresh().catch(() => undefined);
  };
  window.addEventListener('zavorth-control-locale-change', onLocaleChange);
  cleanups.push(() => window.removeEventListener('zavorth-control-locale-change', onLocaleChange));

  try {
    const enhanceIfPresent = (): void => {
      const textarea = document.getElementById('zavorth-config-editor-textarea');
      if (!textarea || textarea.hasAttribute('data-zv-structured')) return;
      cleanups.push(enhanceRawConfigEditor(document, i18n));
    };
    enhanceIfPresent();
    if (typeof MutationObserver !== 'undefined') {
      const configObserver = new MutationObserver(() => enhanceIfPresent());
      configObserver.observe(document.body, { childList: true, subtree: true });
      cleanups.push(() => configObserver.disconnect());
    }
  } catch {
    // Structured config view is progressive enhancement.
  }

  try {
    const pulse = document.getElementById('core-pulse');
    if (pulse && !document.getElementById(MASCOT_HOST_ID)) {
      const mascotHost = document.createElement('span');
      mascotHost.id = MASCOT_HOST_ID;
      mascotHost.style.display = 'inline-flex';
      mascotHost.style.alignItems = 'center';
      mascotHost.style.width = '28px';
      mascotHost.style.height = '28px';
      mascotHost.style.pointerEvents = 'none';
      mascotHost.style.lineHeight = '0';
      pulse.appendChild(mascotHost);
      const pulseMascot = document.createElement('zavorth-mascot') as HTMLElement & { setMood: (mood: string) => void };
      pulseMascot.setAttribute('mood', 'idle');
      pulseMascot.setAttribute('size', '28');
      pulseMascot.setAttribute('theme-scheme', 'system');
      mascotHost.appendChild(pulseMascot);
      const status = createShellCompanionStatusProvider();
      status.subscribe((next) => {
        pulseMascot.setMood(next === 'busy' ? 'processing' : 'idle');
      });
    }
    if (!document.getElementById(PET_HOST_ID)) {
      const petHost = document.createElement('div');
      petHost.id = PET_HOST_ID;
      petHost.className = 'zv-companion-pet-slot';
      petHost.style.display = 'inline-flex';
      petHost.style.alignItems = 'center';
      petHost.style.width = '40px';
      petHost.style.height = '40px';
      petHost.style.pointerEvents = 'none';
      petHost.style.lineHeight = '0';
      trustRail.appendChild(petHost);
      const petMascot = document.createElement('zavorth-mascot') as HTMLElement & { setMood: (mood: string) => void };
      petMascot.setAttribute('mood', 'idle');
      petMascot.setAttribute('size', '40');
      petMascot.setAttribute('theme-scheme', 'system');
      petHost.appendChild(petMascot);
      const status = createShellCompanionStatusProvider();
      status.subscribe((next) => {
        petMascot.setMood(next === 'busy' ? 'processing' : 'idle');
      });
    }
  } catch {
    // Companion is progressive enhancement; the shell works without it.
  }

  return {
    refreshInbox: (): Promise<void> => node.refresh(),
    destroy: (): void => {
      for (const cleanup of cleanups) {
        try {
          cleanup();
        } catch {
          continue;
        }
      }
      try {
        node.remove();
      } catch {
        return;
      }
    },
  };
}
