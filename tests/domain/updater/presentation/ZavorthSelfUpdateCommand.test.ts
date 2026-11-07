import {
  parseSelfUpdateCommandArgs,
  printSelfUpdateHelp,
  runZavorthSelfUpdateCommand,
} from '../../../../src/presentation/cli/updater/ZavorthSelfUpdateCommand';
import { ExecuteSelfUpdateUseCase } from '../../../../src/domain/updater/application/ExecuteSelfUpdateUseCase';
import type { IReleaseFeedPort } from '../../../../src/domain/updater/domain/ports/IReleaseFeedPort';
import type { IBinarySwapPort } from '../../../../src/domain/updater/domain/ports/IBinarySwapPort';

describe('ZavorthSelfUpdateCommand', () => {
  it('parses flags correctly', () => {
    const parsed1 = parseSelfUpdateCommandArgs(['--check', '--force', '--dry-run']);
    expect(parsed1.options.checkOnly).toBe(true);
    expect(parsed1.options.force).toBe(true);
    expect(parsed1.options.dryRun).toBe(true);
    expect(parsed1.isHelp).toBe(false);

    const parsed2 = parseSelfUpdateCommandArgs(['--tag', 'v2.5.0', '--channel', 'canary']);
    expect(parsed2.options.targetTag).toBe('v2.5.0');
    expect(parsed2.options.channel).toBe('canary');

    const parsed3 = parseSelfUpdateCommandArgs(['-h']);
    expect(parsed3.isHelp).toBe(true);
  });

  it('prints help and returns 0 exit code', () => {
    const stdoutSpy = jest.spyOn(process.stdout, 'write').mockImplementation(() => true);
    const code = printSelfUpdateHelp();
    expect(code).toBe(0);
    expect(stdoutSpy).toHaveBeenCalledWith(expect.stringContaining('Usage: zavorth self-update'));
    stdoutSpy.mockRestore();
  });

  it('runs update successfully and returns 0 exit code', async () => {
    const stdoutSpy = jest.spyOn(process.stdout, 'write').mockImplementation(() => true);

    const mockFeed: IReleaseFeedPort = {
      getLatestRelease: jest.fn().mockResolvedValue({
        version: '2.1.0',
        tagName: 'v2.1.0',
        releaseNotes: 'notes',
        publishedAt: '2026-11-04T00:00:00Z',
        prerelease: false,
        assets: [{ name: 'bin', downloadUrl: 'url', sizeBytes: 100 }],
      }),
      downloadAsset: jest.fn().mockResolvedValue({ downloadedBytes: 100, sha256: 'h' }),
      resolvePlatformAsset: jest.fn().mockReturnValue({ name: 'bin', downloadUrl: 'url', sizeBytes: 100 }),
    };

    const mockSwap: IBinarySwapPort = {
      swapBinary: jest.fn().mockResolvedValue({ success: true, rolledBack: false }),
      verifyBinaryHealth: jest.fn().mockResolvedValue(true),
      rollback: jest.fn(),
    };

    const useCase = new ExecuteSelfUpdateUseCase({
      releaseFeed: mockFeed,
      binarySwap: mockSwap,
      currentVersion: '2.0.0',
      getCurrentBinaryPath: () => '/path/bin',
      getPlatform: () => 'linux',
      getArch: () => 'x64',
      getTempDir: () => '/tmp',
    });

    const code = await runZavorthSelfUpdateCommand([], useCase);
    expect(code).toBe(0);
    expect(stdoutSpy).toHaveBeenCalledWith(expect.stringContaining('[OK]'));
    stdoutSpy.mockRestore();
  });

  it('returns 1 and logs rollback when update fails and rolls back', async () => {
    const stdoutSpy = jest.spyOn(process.stdout, 'write').mockImplementation(() => true);
    const stderrSpy = jest.spyOn(process.stderr, 'write').mockImplementation(() => true);

    const mockFeed: IReleaseFeedPort = {
      getLatestRelease: jest.fn().mockResolvedValue({
        version: '2.1.0',
        tagName: 'v2.1.0',
        releaseNotes: 'notes',
        publishedAt: '2026-11-04T00:00:00Z',
        prerelease: false,
        assets: [{ name: 'bin', downloadUrl: 'url', sizeBytes: 100 }],
      }),
      downloadAsset: jest.fn().mockResolvedValue({ downloadedBytes: 100, sha256: 'h' }),
      resolvePlatformAsset: jest.fn().mockReturnValue({ name: 'bin', downloadUrl: 'url', sizeBytes: 100 }),
    };

    const mockSwap: IBinarySwapPort = {
      swapBinary: jest.fn().mockResolvedValue({
        success: true,
        previousBinaryBackupPath: '/path/bin.bak',
        rolledBack: false,
      }),
      verifyBinaryHealth: jest.fn().mockResolvedValue(false), // Health fails
      rollback: jest.fn().mockResolvedValue(true),
    };

    const useCase = new ExecuteSelfUpdateUseCase({
      releaseFeed: mockFeed,
      binarySwap: mockSwap,
      currentVersion: '2.0.0',
      getCurrentBinaryPath: () => '/path/bin',
      getPlatform: () => 'linux',
      getArch: () => 'x64',
      getTempDir: () => '/tmp',
    });

    const code = await runZavorthSelfUpdateCommand([], useCase);
    expect(code).toBe(1);
    expect(stderrSpy).toHaveBeenCalledWith(expect.stringContaining('[Error]'));
    expect(stderrSpy).toHaveBeenCalledWith(expect.stringContaining('[Rollback]'));

    stdoutSpy.mockRestore();
    stderrSpy.mockRestore();
  });
});
