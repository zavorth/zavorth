import { ExecuteSelfUpdateUseCase } from '../../../../src/domain/updater/application/ExecuteSelfUpdateUseCase';
import type { IReleaseFeedPort } from '../../../../src/domain/updater/domain/ports/IReleaseFeedPort';
import type { IBinarySwapPort } from '../../../../src/domain/updater/domain/ports/IBinarySwapPort';
import type { ReleaseInfo } from '../../../../src/domain/updater/domain/models/ReleaseInfo';

describe('ExecuteSelfUpdateUseCase', () => {
  const sampleRelease: ReleaseInfo = {
    version: '2.1.0',
    tagName: 'v2.1.0',
    releaseNotes: 'Performance improvements and bug fixes',
    publishedAt: '2026-11-04T12:00:00Z',
    prerelease: false,
    assets: [
      {
        name: 'zavorth-win32-x64.exe',
        downloadUrl: 'https://example.com/download/zavorth-win32-x64.exe',
        sizeBytes: 50000000,
        sha256: 'abc123expectedhash',
        platform: 'win32',
        arch: 'x64',
      },
    ],
  };

  it('performs complete update cycle when newer version is found (nominal path)', async () => {
    const mockFeed: IReleaseFeedPort = {
      getLatestRelease: jest.fn().mockResolvedValue(sampleRelease),
      downloadAsset: jest.fn().mockResolvedValue({
        downloadedBytes: 50000000,
        sha256: 'abc123expectedhash',
      }),
      resolvePlatformAsset: jest.fn().mockReturnValue(sampleRelease.assets[0]),
    };

    const mockSwap: IBinarySwapPort = {
      swapBinary: jest.fn().mockResolvedValue({
        success: true,
        previousBinaryBackupPath: 'C:\\zavorth\\zavorth.exe.bak',
        rolledBack: false,
      }),
      verifyBinaryHealth: jest.fn().mockResolvedValue(true),
      rollback: jest.fn().mockResolvedValue(true),
    };

    const useCase = new ExecuteSelfUpdateUseCase({
      releaseFeed: mockFeed,
      binarySwap: mockSwap,
      currentVersion: '2.0.0',
      getCurrentBinaryPath: () => 'C:\\zavorth\\zavorth.exe',
      getPlatform: () => 'win32',
      getArch: () => 'x64',
      getTempDir: () => 'C:\\temp',
    });

    const result = await useCase.execute();

    expect(result.success).toBe(true);
    expect(result.applied).toBe(true);
    expect(result.rolledBack).toBe(false);
    expect(result.newVersion).toBe('2.1.0');
    expect(mockFeed.downloadAsset).toHaveBeenCalled();
    expect(mockSwap.swapBinary).toHaveBeenCalled();
    expect(mockSwap.verifyBinaryHealth).toHaveBeenCalled();
    expect(mockSwap.rollback).not.toHaveBeenCalled();
  });

  it('skips update when current version is already latest unless force is requested', async () => {
    const mockFeed: IReleaseFeedPort = {
      getLatestRelease: jest.fn().mockResolvedValue(sampleRelease),
      downloadAsset: jest.fn(),
      resolvePlatformAsset: jest.fn().mockReturnValue(sampleRelease.assets[0]),
    };

    const mockSwap: IBinarySwapPort = {
      swapBinary: jest.fn(),
      verifyBinaryHealth: jest.fn(),
      rollback: jest.fn(),
    };

    const useCase = new ExecuteSelfUpdateUseCase({
      releaseFeed: mockFeed,
      binarySwap: mockSwap,
      currentVersion: '2.1.0',
      getCurrentBinaryPath: () => 'C:\\zavorth\\zavorth.exe',
      getPlatform: () => 'win32',
      getArch: () => 'x64',
      getTempDir: () => 'C:\\temp',
    });

    const result = await useCase.execute();

    expect(result.success).toBe(true);
    expect(result.applied).toBe(false);
    expect(mockFeed.downloadAsset).not.toHaveBeenCalled();
    expect(mockSwap.swapBinary).not.toHaveBeenCalled();
  });

  it('updates when versions match if force flag is passed', async () => {
    const mockFeed: IReleaseFeedPort = {
      getLatestRelease: jest.fn().mockResolvedValue(sampleRelease),
      downloadAsset: jest.fn().mockResolvedValue({
        downloadedBytes: 50000000,
        sha256: 'abc123expectedhash',
      }),
      resolvePlatformAsset: jest.fn().mockReturnValue(sampleRelease.assets[0]),
    };

    const mockSwap: IBinarySwapPort = {
      swapBinary: jest.fn().mockResolvedValue({
        success: true,
        previousBinaryBackupPath: 'C:\\zavorth\\zavorth.exe.bak',
        rolledBack: false,
      }),
      verifyBinaryHealth: jest.fn().mockResolvedValue(true),
      rollback: jest.fn(),
    };

    const useCase = new ExecuteSelfUpdateUseCase({
      releaseFeed: mockFeed,
      binarySwap: mockSwap,
      currentVersion: '2.1.0',
      getCurrentBinaryPath: () => 'C:\\zavorth\\zavorth.exe',
      getPlatform: () => 'win32',
      getArch: () => 'x64',
      getTempDir: () => 'C:\\temp',
    });

    const result = await useCase.execute({ force: true });

    expect(result.success).toBe(true);
    expect(result.applied).toBe(true);
    expect(mockSwap.swapBinary).toHaveBeenCalled();
  });

  it('aborts without applying when checkOnly option is specified', async () => {
    const mockFeed: IReleaseFeedPort = {
      getLatestRelease: jest.fn().mockResolvedValue(sampleRelease),
      downloadAsset: jest.fn(),
      resolvePlatformAsset: jest.fn().mockReturnValue(sampleRelease.assets[0]),
    };

    const mockSwap: IBinarySwapPort = {
      swapBinary: jest.fn(),
      verifyBinaryHealth: jest.fn(),
      rollback: jest.fn(),
    };

    const useCase = new ExecuteSelfUpdateUseCase({
      releaseFeed: mockFeed,
      binarySwap: mockSwap,
      currentVersion: '2.0.0',
      getCurrentBinaryPath: () => 'C:\\zavorth\\zavorth.exe',
      getPlatform: () => 'win32',
      getArch: () => 'x64',
      getTempDir: () => 'C:\\temp',
    });

    const result = await useCase.execute({ checkOnly: true });

    expect(result.success).toBe(true);
    expect(result.applied).toBe(false);
    expect(result.message).toContain('Newer version available: 2.1.0');
    expect(mockFeed.downloadAsset).not.toHaveBeenCalled();
  });

  it('aborts when SHA256 checksum mismatch occurs (edge case: corrupted download)', async () => {
    const mockFeed: IReleaseFeedPort = {
      getLatestRelease: jest.fn().mockResolvedValue(sampleRelease),
      downloadAsset: jest.fn().mockResolvedValue({
        downloadedBytes: 50000000,
        sha256: 'corrupted_different_hash',
      }),
      resolvePlatformAsset: jest.fn().mockReturnValue(sampleRelease.assets[0]),
    };

    const mockSwap: IBinarySwapPort = {
      swapBinary: jest.fn(),
      verifyBinaryHealth: jest.fn(),
      rollback: jest.fn(),
    };

    const useCase = new ExecuteSelfUpdateUseCase({
      releaseFeed: mockFeed,
      binarySwap: mockSwap,
      currentVersion: '2.0.0',
      getCurrentBinaryPath: () => 'C:\\zavorth\\zavorth.exe',
      getPlatform: () => 'win32',
      getArch: () => 'x64',
      getTempDir: () => 'C:\\temp',
    });

    const result = await useCase.execute();

    expect(result.success).toBe(false);
    expect(result.applied).toBe(false);
    expect(result.message).toContain('Integrity check failed');
    expect(mockSwap.swapBinary).not.toHaveBeenCalled();
  });

  it('triggers automatic rollback when post-flight health verification fails (edge case: broken binary)', async () => {
    const mockFeed: IReleaseFeedPort = {
      getLatestRelease: jest.fn().mockResolvedValue(sampleRelease),
      downloadAsset: jest.fn().mockResolvedValue({
        downloadedBytes: 50000000,
        sha256: 'abc123expectedhash',
      }),
      resolvePlatformAsset: jest.fn().mockReturnValue(sampleRelease.assets[0]),
    };

    const mockSwap: IBinarySwapPort = {
      swapBinary: jest.fn().mockResolvedValue({
        success: true,
        previousBinaryBackupPath: 'C:\\zavorth\\zavorth.exe.bak',
        rolledBack: false,
      }),
      verifyBinaryHealth: jest.fn().mockResolvedValue(false), // Broken health
      rollback: jest.fn().mockResolvedValue(true),
    };

    const useCase = new ExecuteSelfUpdateUseCase({
      releaseFeed: mockFeed,
      binarySwap: mockSwap,
      currentVersion: '2.0.0',
      getCurrentBinaryPath: () => 'C:\\zavorth\\zavorth.exe',
      getPlatform: () => 'win32',
      getArch: () => 'x64',
      getTempDir: () => 'C:\\temp',
    });

    const result = await useCase.execute();

    expect(result.success).toBe(false);
    expect(result.applied).toBe(false);
    expect(result.rolledBack).toBe(true);
    expect(result.message).toContain('Reverted to previous version automatically');
    expect(mockSwap.rollback).toHaveBeenCalledWith(
      'C:\\zavorth\\zavorth.exe',
      'C:\\zavorth\\zavorth.exe.bak',
    );
  });

  it('simulates update without touching disk when dryRun is set', async () => {
    const mockFeed: IReleaseFeedPort = {
      getLatestRelease: jest.fn().mockResolvedValue(sampleRelease),
      downloadAsset: jest.fn(),
      resolvePlatformAsset: jest.fn().mockReturnValue(sampleRelease.assets[0]),
    };

    const mockSwap: IBinarySwapPort = {
      swapBinary: jest.fn(),
      verifyBinaryHealth: jest.fn(),
      rollback: jest.fn(),
    };

    const useCase = new ExecuteSelfUpdateUseCase({
      releaseFeed: mockFeed,
      binarySwap: mockSwap,
      currentVersion: '2.0.0',
      getCurrentBinaryPath: () => 'C:\\zavorth\\zavorth.exe',
      getPlatform: () => 'win32',
      getArch: () => 'x64',
      getTempDir: () => 'C:\\temp',
    });

    const result = await useCase.execute({ dryRun: true });

    expect(result.success).toBe(true);
    expect(result.applied).toBe(false);
    expect(result.message).toContain('[Dry Run]');
    expect(mockFeed.downloadAsset).not.toHaveBeenCalled();
    expect(mockSwap.swapBinary).not.toHaveBeenCalled();
  });

  it('fails gracefully when no compatible platform asset is available in release', async () => {
    const mockFeed: IReleaseFeedPort = {
      getLatestRelease: jest.fn().mockResolvedValue(sampleRelease),
      downloadAsset: jest.fn(),
      resolvePlatformAsset: jest.fn().mockReturnValue(null),
    };

    const mockSwap: IBinarySwapPort = {
      swapBinary: jest.fn(),
      verifyBinaryHealth: jest.fn(),
      rollback: jest.fn(),
    };

    const useCase = new ExecuteSelfUpdateUseCase({
      releaseFeed: mockFeed,
      binarySwap: mockSwap,
      currentVersion: '2.0.0',
      getCurrentBinaryPath: () => 'C:\\zavorth\\zavorth.exe',
      getPlatform: () => 'win32',
      getArch: () => 'x64',
      getTempDir: () => 'C:\\temp',
    });

    const result = await useCase.execute();

    expect(result.success).toBe(false);
    expect(result.applied).toBe(false);
    expect(result.message).toContain('No compatible binary release asset found');
    expect(mockSwap.swapBinary).not.toHaveBeenCalled();
  });

  it('handles binary swap failure and returns diagnostic error', async () => {
    const mockFeed: IReleaseFeedPort = {
      getLatestRelease: jest.fn().mockResolvedValue(sampleRelease),
      downloadAsset: jest.fn().mockResolvedValue({
        downloadedBytes: 50000000,
        sha256: 'abc123expectedhash',
      }),
      resolvePlatformAsset: jest.fn().mockReturnValue(sampleRelease.assets[0]),
    };

    const mockSwap: IBinarySwapPort = {
      swapBinary: jest.fn().mockResolvedValue({
        success: false,
        rolledBack: false,
        error: 'EACCES: permission denied',
      }),
      verifyBinaryHealth: jest.fn(),
      rollback: jest.fn(),
    };

    const useCase = new ExecuteSelfUpdateUseCase({
      releaseFeed: mockFeed,
      binarySwap: mockSwap,
      currentVersion: '2.0.0',
      getCurrentBinaryPath: () => 'C:\\zavorth\\zavorth.exe',
      getPlatform: () => 'win32',
      getArch: () => 'x64',
      getTempDir: () => 'C:\\temp',
    });

    const result = await useCase.execute();

    expect(result.success).toBe(false);
    expect(result.applied).toBe(false);
    expect(result.message).toContain('Binary replacement failed: EACCES: permission denied');
  });
});
