import os from 'node:os';
import path from 'node:path';
import { GitHubReleaseAdapter } from '../../../../src/domain/updater/infrastructure/GitHubReleaseAdapter';
import type { ReleaseAsset, ReleaseInfo } from '../../../../src/domain/updater/domain/models/ReleaseInfo';
import type * as fs from 'node:fs';
import type * as crypto from 'node:crypto';

describe('GitHubReleaseAdapter', () => {
  const sampleGitHubRelease = {
    tag_name: 'v2.5.0',
    body: '## Release notes v2.5.0\n- High resilience update engine',
    published_at: '2026-11-05T00:00:00Z',
    prerelease: false,
    assets: [
      {
        name: 'zavorth-win32-x64.exe',
        browser_download_url: 'https://github.com/zavorth/zavorth/releases/download/v2.5.0/zavorth-win32-x64.exe',
        size: 45000000,
      },
      {
        name: 'zavorth-darwin-arm64',
        browser_download_url: 'https://github.com/zavorth/zavorth/releases/download/v2.5.0/zavorth-darwin-arm64',
        size: 42000000,
      },
      {
        name: 'zavorth-linux-x64',
        browser_download_url: 'https://github.com/zavorth/zavorth/releases/download/v2.5.0/zavorth-linux-x64',
        size: 43000000,
      },
    ],
  };

  it('fetches and normalizes the latest release successfully', async () => {
    const mockFetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: jest.fn().mockResolvedValue(sampleGitHubRelease),
    });

    const adapter = new GitHubReleaseAdapter({
      owner: 'testowner',
      repo: 'testrepo',
      fetchFn: mockFetch as unknown as typeof fetch,
    });

    const release = await adapter.getLatestRelease();

    expect(release).not.toBeNull();
    expect(release?.version).toBe('2.5.0');
    expect(release?.tagName).toBe('v2.5.0');
    expect(release?.releaseNotes).toContain('High resilience update engine');
    expect(release?.assets.length).toBe(3);
    expect(release?.assets[0].platform).toBe('win32');
    expect(release?.assets[0].arch).toBe('x64');
    expect(mockFetch).toHaveBeenCalledWith(
      'https://api.github.com/repos/testowner/testrepo/releases/latest',
      expect.objectContaining({
        headers: expect.objectContaining({
          Accept: 'application/vnd.github.v3+json',
        }),
      }),
    );
  });

  it('targets specific release tag when targetTag filter is specified', async () => {
    const mockFetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: jest.fn().mockResolvedValue(sampleGitHubRelease),
    });

    const adapter = new GitHubReleaseAdapter({
      fetchFn: mockFetch as unknown as typeof fetch,
    });

    await adapter.getLatestRelease({ targetTag: 'v2.5.0' });

    expect(mockFetch).toHaveBeenCalledWith(
      'https://api.github.com/repos/zavorth/zavorth/releases/tags/v2.5.0',
      expect.anything(),
    );
  });

  it('returns null when release returns HTTP 404 (no releases found)', async () => {
    const mockFetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 404,
      statusText: 'Not Found',
    });

    const adapter = new GitHubReleaseAdapter({
      fetchFn: mockFetch as unknown as typeof fetch,
    });

    const release = await adapter.getLatestRelease();
    expect(release).toBeNull();
  });

  it('throws descriptive error when release feed returns non-404 error status', async () => {
    const mockFetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 500,
      statusText: 'Internal Server Error',
    });

    const adapter = new GitHubReleaseAdapter({
      fetchFn: mockFetch as unknown as typeof fetch,
    });

    await expect(adapter.getLatestRelease()).rejects.toThrow(
      'Release feed returned HTTP 500: Internal Server Error',
    );
  });

  it('attaches authorization header when API token is provided', async () => {
    const mockFetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: jest.fn().mockResolvedValue(sampleGitHubRelease),
    });

    const adapter = new GitHubReleaseAdapter({
      apiToken: 'ghp_secret_token_123',
      fetchFn: mockFetch as unknown as typeof fetch,
    });

    await adapter.getLatestRelease();

    expect(mockFetch).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: 'Bearer ghp_secret_token_123',
        }),
      }),
    );
  });

  it('downloads asset, creates directory, writes file, and computes SHA256', async () => {
    const fakeBytes = new Uint8Array([1, 2, 3, 4, 5]);
    const mockFetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      arrayBuffer: jest.fn().mockResolvedValue(fakeBytes.buffer),
    });

    const mockFs = {
      existsSync: jest.fn().mockReturnValue(false),
      mkdirSync: jest.fn(),
      writeFileSync: jest.fn(),
    };

    const mockHash = {
      update: jest.fn().mockReturnThis(),
      digest: jest.fn().mockReturnValue('mockedsha256hash'),
    };
    const mockCrypto = {
      createHash: jest.fn().mockReturnValue(mockHash),
    };

    const adapter = new GitHubReleaseAdapter({
      fetchFn: mockFetch as unknown as typeof fetch,
      fsModule: mockFs as unknown as typeof fs,
      cryptoModule: mockCrypto as unknown as typeof crypto,
    });

    const asset: ReleaseAsset = {
      name: 'zavorth-win32-x64.exe',
      downloadUrl: 'https://example.com/download.exe',
      sizeBytes: fakeBytes.length,
      platform: 'win32',
      arch: 'x64',
    };

    // The staging directory is a host path: `downloadAsset` uses the host
    // path implementation, so the fixture must not hardcode Windows separators.
    const stagingDir = path.join(os.tmpdir(), 'zavorth-update-staging');
    const destinationPath = path.join(stagingDir, 'zavorth.exe');
    const result = await adapter.downloadAsset(asset, destinationPath);

    expect(mockFs.mkdirSync).toHaveBeenCalledWith(stagingDir, { recursive: true });
    expect(mockFs.writeFileSync).toHaveBeenCalledWith(destinationPath, Buffer.from(fakeBytes));
    expect(result.sha256).toBe('mockedsha256hash');
    expect(result.downloadedBytes).toBe(fakeBytes.length);
  });

  it('throws error when download returns non-200 status code', async () => {
    const mockFetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 403,
    });

    const mockFs = {
      existsSync: jest.fn().mockReturnValue(true),
    };

    const adapter = new GitHubReleaseAdapter({
      fetchFn: mockFetch as unknown as typeof fetch,
      fsModule: mockFs as unknown as typeof fs,
    });

    const asset: ReleaseAsset = {
      name: 'zavorth.exe',
      downloadUrl: 'https://example.com/download.exe',
      sizeBytes: 100,
    };

    await expect(adapter.downloadAsset(asset, 'C:\\temp\\zavorth.exe')).rejects.toThrow(
      'Failed to download asset from https://example.com/download.exe: HTTP 403',
    );
  });

  it('resolves platform asset matching platform and architecture', () => {
    const adapter = new GitHubReleaseAdapter();
    const release: ReleaseInfo = {
      version: '2.5.0',
      tagName: 'v2.5.0',
      releaseNotes: '',
      publishedAt: '2026-11-05T00:00:00Z',
      prerelease: false,
      assets: [
        {
          name: 'zavorth-win32-x64.exe',
          downloadUrl: 'https://example.com/win.exe',
          sizeBytes: 1000,
          platform: 'win32',
          arch: 'x64',
        },
        {
          name: 'zavorth-darwin-arm64',
          downloadUrl: 'https://example.com/darwin.bin',
          sizeBytes: 1000,
          platform: 'darwin',
          arch: 'arm64',
        },
      ],
    };

    const winAsset = adapter.resolvePlatformAsset(release, 'win32', 'x64');
    expect(winAsset?.name).toBe('zavorth-win32-x64.exe');

    const macAsset = adapter.resolvePlatformAsset(release, 'darwin', 'arm64');
    expect(macAsset?.name).toBe('zavorth-darwin-arm64');

    const linuxAsset = adapter.resolvePlatformAsset(release, 'linux', 'x64');
    expect(linuxAsset).toBeNull();
  });
});
