/**
 * EvolutionsE2EHarness.ts
 *
 * Dedicated Opaque-Box E2E Test Harness for Zavorth's 4 Architectural Evolutions:
 * 1. Channel as a Folder Plugin System
 * 2. Local Vendor Cache for Offline Visualization
 * 3. Universal Bidirectional Bridge
 * 4. Native Right Rail Preview Artifacts
 *
 * Strictly typed (Zero any), English-First, genuine state and crypto verification.
 */

import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  parseChannelPluginManifest,
  type ChannelPluginManifest,
  type ChannelPluginCapabilitySet,
} from '../../../src/domain/channels/application/plugins/ChannelPluginManifest.js';
import { PLATFORM_KEYS, type PlatformKey } from '../../../src/contracts/core/PlatformContract.js';

// ============================================================================
// Evolution 1 Contracts & Models
// ============================================================================

export interface DiscoveredChannelPlugin {
  manifest: ChannelPluginManifest;
  folderPath: string;
  entrypointPath: string;
}

export function isPlatformKeyOpenUnion(key: string): key is PlatformKey {
  return typeof key === 'string' && key.trim().length > 0;
}

export function deriveFeatureProfileFromManifest(manifest: ChannelPluginManifest): {
  markdown: boolean;
  inlineButtons: boolean;
  media: boolean;
  threads: boolean;
  webhooks: boolean;
  transport: 'native' | 'webhook' | 'polling';
} {
  return {
    markdown: manifest.capabilities.sendMessage,
    inlineButtons: manifest.capabilities.interactiveApprovals,
    media: manifest.capabilities.mediaAttachments,
    threads: manifest.capabilities.sessionManagement,
    webhooks: manifest.capabilities.webhookIngress,
    transport: manifest.capabilities.webhookIngress ? 'webhook' : 'native',
  };
}

// ============================================================================
// Evolution 2 Contracts & Models (Vendor Cache)
// ============================================================================

export interface VendorAssetItem {
  package: string;
  version: string;
  relativePath: string;
  sha256: string;
  contentType: string;
  sizeBytes: number;
}

export interface VendorManifest {
  version: 1;
  updatedAt: string;
  assets: Record<string, VendorAssetItem>;
}

export class LocalVendorCacheManager {
  readonly vendorDir: string;
  readonly manifestPath: string;

  constructor(baseDir?: string) {
    this.vendorDir = baseDir || path.join(process.cwd(), '.zavorth', 'vendor');
    this.manifestPath = path.join(this.vendorDir, 'manifest.json');
  }

  ensureDirectories(): void {
    if (!fs.existsSync(this.vendorDir)) {
      fs.mkdirSync(this.vendorDir, { recursive: true });
    }
  }

  calculateSha256(content: Buffer | string): string {
    const buffer = typeof content === 'string' ? Buffer.from(content, 'utf8') : content;
    return crypto.createHash('sha256').update(buffer).digest('hex');
  }

  writeAsset(pkg: string, relativePath: string, version: string, contentType: string, content: Buffer | string): VendorAssetItem {
    this.ensureDirectories();
    const pkgDir = path.join(this.vendorDir, pkg);
    if (!fs.existsSync(pkgDir)) {
      fs.mkdirSync(pkgDir, { recursive: true });
    }

    const filePath = path.join(pkgDir, relativePath);
    const parentDir = path.dirname(filePath);
    if (!fs.existsSync(parentDir)) {
      fs.mkdirSync(parentDir, { recursive: true });
    }

    const buffer = typeof content === 'string' ? Buffer.from(content, 'utf8') : content;
    fs.writeFileSync(filePath, buffer);

    const sha256 = this.calculateSha256(buffer);
    const assetItem: VendorAssetItem = {
      package: pkg,
      version,
      relativePath,
      sha256,
      contentType,
      sizeBytes: buffer.byteLength,
    };

    this.recordInManifest(assetItem);
    return assetItem;
  }

  private recordInManifest(asset: VendorAssetItem): void {
    let manifest: VendorManifest = {
      version: 1,
      updatedAt: new Date().toISOString(),
      assets: {},
    };

    if (fs.existsSync(this.manifestPath)) {
      try {
        const raw = fs.readFileSync(this.manifestPath, 'utf8');
        manifest = JSON.parse(raw) as VendorManifest;
      } catch {
        // Fall back to fresh manifest
      }
    }

    const key = `${asset.package}/${asset.relativePath}`;
    manifest.assets[key] = asset;
    manifest.updatedAt = new Date().toISOString();

    fs.writeFileSync(this.manifestPath, JSON.stringify(manifest, null, 2), 'utf8');
  }

  verifyAssetIntegrity(pkg: string, relativePath: string): { valid: boolean; reason?: string } {
    const key = `${pkg}/${relativePath}`;
    if (!fs.existsSync(this.manifestPath)) {
      return { valid: false, reason: 'Manifest not found' };
    }

    const manifest = JSON.parse(fs.readFileSync(this.manifestPath, 'utf8')) as VendorManifest;
    const entry = manifest.assets[key];
    if (!entry) {
      return { valid: false, reason: `Asset not registered in manifest: ${key}` };
    }

    const filePath = path.join(this.vendorDir, pkg, relativePath);
    if (!fs.existsSync(filePath)) {
      return { valid: false, reason: `Physical file missing: ${filePath}` };
    }

    const content = fs.readFileSync(filePath);
    const currentHash = this.calculateSha256(content);

    if (currentHash !== entry.sha256) {
      return { valid: false, reason: `Checksum mismatch: expected ${entry.sha256}, got ${currentHash}` };
    }

    return { valid: true };
  }

  resolveUrl(vendorToken: string, context: 'http' | 'electron' | 'inline'): string {
    const parts = vendorToken.split('/');
    const pkg = parts[0];
    const rel = parts.slice(1).join('/');

    const integrity = this.verifyAssetIntegrity(pkg, rel);
    if (!integrity.valid) {
      throw new Error(`Vendor asset integrity check failed for ${vendorToken}: ${integrity.reason}`);
    }

    if (context === 'http') {
      return `/api/vendor/${pkg}/${rel}`;
    }
    if (context === 'electron') {
      return `zavorth-vendor://${pkg}/${rel}`;
    }

    // Inline context returns safe base64 or raw content
    const filePath = path.join(this.vendorDir, pkg, rel);
    return fs.readFileSync(filePath, 'utf8');
  }

  cleanup(): void {
    if (fs.existsSync(this.vendorDir)) {
      try {
        fs.rmSync(this.vendorDir, { recursive: true, force: true });
      } catch {
        // ignore cleanup error
      }
    }
  }
}

// ============================================================================
// Evolution 3 Contracts & Models (Universal Bidirectional Bridge)
// ============================================================================

export const PRISM_CHANNELS = {
  STATE_SYNC: 'zavorth:prism:state-sync',
  STATE_UPDATE: 'zavorth:prism:state-update',
  INTENT: 'zavorth:prism:intent',
  EVENT: 'zavorth:prism:event',
  RESIZE: 'zavorth:prism:resize',
  THEME: 'zavorth:prism:theme',
} as const;

export type PrismChannelType = (typeof PRISM_CHANNELS)[keyof typeof PRISM_CHANNELS];

export interface PrismBridgeMessage<T = unknown> {
  type: PrismChannelType;
  token: string;
  payload?: T;
  patch?: Record<string, unknown>;
  prompt?: string;
  displayKind?: 'hidden' | 'visible';
  height?: number;
  theme?: Record<string, string>;
}

export class MockPrismBridgeHost {
  private widgetStates: Map<string, Record<string, unknown>> = new Map();
  private submittedIntents: Array<{ prompt: string; displayKind?: 'hidden' | 'visible'; token: string }> = [];
  private downwardDispatches: Array<{ token: string; message: PrismBridgeMessage }> = [];
  private resizeEvents: Array<{ token: string; height: number }> = [];

  registerWidget(token: string, initialState: Record<string, unknown> = {}): void {
    this.widgetStates.set(token, { ...initialState });
  }

  getWidgetState(token: string): Record<string, unknown> | undefined {
    return this.widgetStates.get(token);
  }

  getIntents(): Array<{ prompt: string; displayKind?: 'hidden' | 'visible'; token: string }> {
    return [...this.submittedIntents];
  }

  getDownwardDispatches(): Array<{ token: string; message: PrismBridgeMessage }> {
    return [...this.downwardDispatches];
  }

  getResizeEvents(): Array<{ token: string; height: number }> {
    return [...this.resizeEvents];
  }

  handleIframeMessage(msg: PrismBridgeMessage): void {
    if (!msg.token) {
      throw new Error('Bridge message rejected: missing mount token');
    }

    switch (msg.type) {
      case PRISM_CHANNELS.STATE_SYNC: {
        if (!msg.patch || typeof msg.patch !== 'object') {
          throw new Error('State sync patch must be a non-null object');
        }
        const current = this.widgetStates.get(msg.token) || {};
        this.widgetStates.set(msg.token, { ...current, ...msg.patch });
        break;
      }
      case PRISM_CHANNELS.INTENT: {
        if (!msg.prompt || typeof msg.prompt !== 'string') {
          throw new Error('Intent message must carry a non-empty string prompt');
        }
        const sanitizedPrompt = msg.prompt.trim().slice(0, 500);
        this.submittedIntents.push({
          prompt: sanitizedPrompt,
          displayKind: msg.displayKind ?? 'visible',
          token: msg.token,
        });
        break;
      }
      case PRISM_CHANNELS.RESIZE: {
        if (typeof msg.height === 'number') {
          this.resizeEvents.push({ token: msg.token, height: msg.height });
        }
        break;
      }
      default:
        // Ignore unhandled channel types gracefully
        break;
    }
  }

  broadcastStateUpdate(token: string, update: Record<string, unknown>): void {
    const current = this.widgetStates.get(token) || {};
    const merged = { ...current, ...update };
    this.widgetStates.set(token, merged);

    const message: PrismBridgeMessage = {
      type: PRISM_CHANNELS.STATE_UPDATE,
      token,
      patch: update,
    };
    this.downwardDispatches.push({ token, message });
  }
}

// ============================================================================
// Evolution 4 Contracts & Models (Right Rail Preview)
// ============================================================================

export type RightRailTabId = `artifact:${string}` | `file:${string}` | `url:${string}` | `widget:${string}` | `bot:${string}`;

export interface PreviewArtifact {
  id: string;
  title: string;
  kind: 'html' | 'svg' | 'code';
  content: string;
  version: number;
  maxVersion: number;
  versions: Record<number, string>;
}

export function injectThemePrelude(html: string, tokens: { bgEditor?: string; textPrimary?: string; accent?: string } = {}): string {
  const bg = tokens.bgEditor || 'var(--ui-bg-editor, #1e1e2e)';
  const text = tokens.textPrimary || 'var(--ui-text-primary, #cdd6f4)';
  const preludeStyle = `
    <style id="zavorth-theme-prelude">
      :root {
        --ui-bg-editor: ${bg};
        --ui-text-primary: ${text};
        background-color: ${bg} !important;
        color: ${text} !important;
      }
      html, body {
        background-color: ${bg} !important;
        color: ${text} !important;
      }
    </style>
  `;

  if (html.includes('<head>')) {
    return html.replace('<head>', `<head>${preludeStyle}`);
  }
  return `${preludeStyle}\n${html}`;
}

export function routeRightRailTarget(tabId: RightRailTabId): {
  kind: 'artifact' | 'file' | 'url' | 'widget' | 'bot';
  targetId: string;
  handler: 'DesktopPrismWidgetHost' | 'LocalFilePreview' | 'ArtifactLiveView' | 'WebBrowserBar' | 'BotScreen';
} {
  const colonIndex = tabId.indexOf(':');
  if (colonIndex === -1) {
    throw new Error(`Invalid RightRailTabId: ${tabId}`);
  }

  const prefix = tabId.slice(0, colonIndex);
  const targetId = tabId.slice(colonIndex + 1);

  switch (prefix) {
    case 'widget':
      return { kind: 'widget', targetId, handler: 'DesktopPrismWidgetHost' };
    case 'artifact':
      return { kind: 'artifact', targetId, handler: 'ArtifactLiveView' };
    case 'file':
      return { kind: 'file', targetId, handler: 'LocalFilePreview' };
    case 'url':
      return { kind: 'url', targetId, handler: 'WebBrowserBar' };
    case 'bot':
      return { kind: 'bot', targetId, handler: 'BotScreen' };
    default:
      throw new Error(`Unsupported RightRail target prefix: ${prefix}`);
  }
}
