/**
 * GitHub Release Feed Adapter
 *
 * Implements IReleaseFeedPort to discover and download assets from
 * GitHub Releases API or compatible endpoint (Gitea, Forgejo, local proxy).
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import * as crypto from 'node:crypto';
import type {
  IReleaseFeedPort,
  ReleaseFeedFilter,
} from '../domain/ports/IReleaseFeedPort.js';
import type { ReleaseAsset, ReleaseInfo } from '../domain/models/ReleaseInfo.js';
import { connectorCredentials } from '@zavorth/config/credentials.js';

export interface GitHubReleaseAdapterOptions {
  readonly owner?: string;
  readonly repo?: string;
  readonly feedBaseUrl?: string;
  readonly apiToken?: string;
  readonly fetchFn?: typeof fetch;
  readonly fsModule?: typeof fs;
  readonly cryptoModule?: typeof crypto;
}

interface RawGitHubAsset {
  name: string;
  browser_download_url: string;
  size: number;
}

interface RawGitHubRelease {
  tag_name: string;
  body?: string;
  published_at?: string;
  prerelease?: boolean;
  assets?: RawGitHubAsset[];
}

export class GitHubReleaseAdapter implements IReleaseFeedPort {
  private readonly owner: string;
  private readonly repo: string;
  private readonly baseUrl: string;
  private readonly apiToken?: string;
  private readonly customFetch: typeof fetch;
  private readonly fileSystem: typeof fs;
  private readonly hashCrypto: typeof crypto;

  public constructor(options: GitHubReleaseAdapterOptions = {}) {
    this.owner = options.owner || 'zavorth';
    this.repo = options.repo || 'zavorth';
    this.baseUrl = (options.feedBaseUrl || 'https://api.github.com').replace(/\/+$/, '');
    this.apiToken = options.apiToken || connectorCredentials.githubToken();
    this.customFetch = options.fetchFn || globalThis.fetch;
    this.fileSystem = options.fsModule || fs;
    this.hashCrypto = options.cryptoModule || crypto;
  }

  public async getLatestRelease(filter: ReleaseFeedFilter = {}): Promise<ReleaseInfo | null> {
    const headers: Record<string, string> = {
      Accept: 'application/vnd.github.v3+json',
      'User-Agent': 'Zavorth-Updater/2.0',
    };
    if (this.apiToken) {
      headers.Authorization = `Bearer ${this.apiToken}`;
    }

    const endpoint = filter.targetTag
      ? `${this.baseUrl}/repos/${this.owner}/${this.repo}/releases/tags/${filter.targetTag}`
      : `${this.baseUrl}/repos/${this.owner}/${this.repo}/releases/latest`;

    try {
      const response = await this.customFetch(endpoint, { headers });
      if (!response.ok) {
        if (response.status === 404) return null;
        throw new Error(`Release feed returned HTTP ${response.status}: ${response.statusText}`);
      }

      const raw = (await response.json()) as RawGitHubRelease;
      const rawAssets = Array.isArray(raw.assets) ? raw.assets : [];

      const assets: ReleaseAsset[] = rawAssets.map((a) => {
        const platform = this.inferPlatform(a.name);
        const arch = this.inferArch(a.name);
        return {
          name: a.name,
          downloadUrl: a.browser_download_url,
          sizeBytes: a.size,
          platform,
          arch,
        };
      });

      return {
        version: String(raw.tag_name || '').replace(/^v/i, ''),
        tagName: raw.tag_name,
        releaseNotes: raw.body || '',
        publishedAt: raw.published_at || new Date().toISOString(),
        prerelease: Boolean(raw.prerelease),
        assets,
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(`Failed to query release feed from ${endpoint}: ${message}`);
    }
  }

  public async downloadAsset(
    asset: ReleaseAsset,
    destinationPath: string,
  ): Promise<{ downloadedBytes: number; sha256: string }> {
    const parentDir = path.dirname(destinationPath);
    if (!this.fileSystem.existsSync(parentDir)) {
      this.fileSystem.mkdirSync(parentDir, { recursive: true });
    }

    const headers: Record<string, string> = {
      Accept: 'application/octet-stream',
      'User-Agent': 'Zavorth-Updater/2.0',
    };
    if (this.apiToken) {
      headers.Authorization = `Bearer ${this.apiToken}`;
    }

    const response = await this.customFetch(asset.downloadUrl, { headers });
    if (!response.ok) {
      throw new Error(`Failed to download asset from ${asset.downloadUrl}: HTTP ${response.status}`);
    }

    const arrayBuffer = await response.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    this.fileSystem.writeFileSync(destinationPath, buffer);

    const hash = this.hashCrypto.createHash('sha256').update(buffer).digest('hex');
    return {
      downloadedBytes: buffer.length,
      sha256: hash,
    };
  }

  public resolvePlatformAsset(
    release: ReleaseInfo,
    platform: 'win32' | 'darwin' | 'linux',
    arch: 'x64' | 'arm64',
  ): ReleaseAsset | null {
    const matches = release.assets.filter((a) => {
      const platMatch = a.platform === platform || this.inferPlatform(a.name) === platform;
      const archMatch = a.arch === arch || this.inferArch(a.name) === arch;
      return platMatch && archMatch;
    });

    if (matches.length > 0) {
      return matches[0];
    }

    // Fallback: match by filename substring heuristics
    const targetSubstring = platform === 'win32' ? '.exe' : platform;
    const fallback = release.assets.find(
      (a) => a.name.toLowerCase().includes(targetSubstring) && a.name.toLowerCase().includes(arch),
    );

    return fallback || null;
  }

  private inferPlatform(filename: string): 'win32' | 'darwin' | 'linux' | undefined {
    const lower = filename.toLowerCase();
    if (lower.includes('win') || lower.endsWith('.exe')) return 'win32';
    if (lower.includes('darwin') || lower.includes('mac') || lower.includes('apple')) return 'darwin';
    if (lower.includes('linux')) return 'linux';
    return undefined;
  }

  private inferArch(filename: string): 'x64' | 'arm64' | undefined {
    const lower = filename.toLowerCase();
    if (lower.includes('arm64') || lower.includes('aarch64')) return 'arm64';
    if (lower.includes('x64') || lower.includes('x86_64') || lower.includes('amd64')) return 'x64';
    return undefined;
  }
}
