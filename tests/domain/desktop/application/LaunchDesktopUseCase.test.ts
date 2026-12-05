import { LaunchDesktopUseCase } from '../../../../src/domain/desktop/application/LaunchDesktopUseCase';
import { ElectronDesktopLauncherAdapter } from '../../../../src/domain/desktop/infrastructure/ElectronDesktopLauncherAdapter';
import type { IDesktopLauncherPort } from '../../../../src/domain/desktop/domain/ports/IDesktopLauncherPort';

describe('LaunchDesktopUseCase', () => {
  it('launches installed desktop binary when located on host', async () => {
    const mockLauncher: IDesktopLauncherPort = {
      locateDesktopBinary: jest.fn().mockResolvedValue('C:\\Program Files\\Zavorth\\Zavorth.exe'),
      isDevelopmentAvailable: jest.fn().mockResolvedValue(false),
      launch: jest.fn().mockResolvedValue({
        success: true,
        mode: 'installed',
        path: 'C:\\Program Files\\Zavorth\\Zavorth.exe',
        processId: 1234,
        message: 'Launched installed binary',
      }),
    };

    const useCase = new LaunchDesktopUseCase(mockLauncher);
    const result = await useCase.execute();

    expect(result.success).toBe(true);
    expect(result.mode).toBe('installed');
    expect(mockLauncher.launch).toHaveBeenCalledWith({ dev: false });
  });

  it('falls back to development environment when installed binary is not found', async () => {
    const mockLauncher: IDesktopLauncherPort = {
      locateDesktopBinary: jest.fn().mockResolvedValue(null),
      isDevelopmentAvailable: jest.fn().mockResolvedValue(true),
      launch: jest.fn().mockResolvedValue({
        success: true,
        mode: 'development',
        path: '/workspace/apps/zavorth-desktop',
        processId: 5678,
        message: 'Launched dev server',
      }),
    };

    const useCase = new LaunchDesktopUseCase(mockLauncher);
    const result = await useCase.execute();

    expect(result.success).toBe(true);
    expect(result.mode).toBe('development');
    expect(mockLauncher.launch).toHaveBeenCalledWith({ dev: true });
  });

  it('forces development launch when options.dev is true and dev is available', async () => {
    const mockLauncher: IDesktopLauncherPort = {
      locateDesktopBinary: jest.fn().mockResolvedValue('C:\\Program Files\\Zavorth\\Zavorth.exe'),
      isDevelopmentAvailable: jest.fn().mockResolvedValue(true),
      launch: jest.fn().mockResolvedValue({
        success: true,
        mode: 'development',
        path: '/workspace/apps/zavorth-desktop',
        message: 'Forced dev mode',
      }),
    };

    const useCase = new LaunchDesktopUseCase(mockLauncher);
    const result = await useCase.execute({ dev: true });

    expect(result.success).toBe(true);
    expect(result.mode).toBe('development');
    expect(mockLauncher.launch).toHaveBeenCalledWith({ dev: true });
  });

  it('returns not_found when neither installed binary nor dev environment exists', async () => {
    const mockLauncher: IDesktopLauncherPort = {
      locateDesktopBinary: jest.fn().mockResolvedValue(null),
      isDevelopmentAvailable: jest.fn().mockResolvedValue(false),
      launch: jest.fn(),
    };

    const useCase = new LaunchDesktopUseCase(mockLauncher);
    const result = await useCase.execute();

    expect(result.success).toBe(false);
    expect(result.mode).toBe('not_found');
    expect(mockLauncher.launch).not.toHaveBeenCalled();
    expect(result.message).toContain('Zavorth Desktop is not installed');
  });
});

describe('ElectronDesktopLauncherAdapter', () => {
  it('detects binary when ZAVORTH_DESKTOP_PATH is set', async () => {
    const adapter = new ElectronDesktopLauncherAdapter({
      platform: 'win32',
      env: { ZAVORTH_DESKTOP_PATH: 'C:\\custom\\zavorth.exe' },
      fsExistsSync: (p) => p === 'C:\\custom\\zavorth.exe',
    });

    const binary = await adapter.locateDesktopBinary();
    expect(binary).toContain('zavorth.exe');
  });

  it('scans standard Windows AppData and Program Files locations', async () => {
    const expected = 'C:\\Users\\test\\AppData\\Local\\Programs\\Zavorth\\apps\\zavorth-desktop\\Zavorth Desktop.exe';
    const adapter = new ElectronDesktopLauncherAdapter({
      platform: 'win32',
      env: { LOCALAPPDATA: 'C:\\Users\\test\\AppData\\Local' },
      fsExistsSync: (p) => p === expected,
    });

    const binary = await adapter.locateDesktopBinary();
    expect(binary).toBe(expected);
  });

  it('keeps the legacy Zavorth.exe installation as a fallback', async () => {
    const expected = 'C:\\Program Files\\Zavorth\\Zavorth.exe';
    const adapter = new ElectronDesktopLauncherAdapter({
      platform: 'win32',
      env: { ProgramFiles: 'C:\\Program Files' },
      fsExistsSync: (p) => p === expected,
    });

    const binary = await adapter.locateDesktopBinary();
    expect(binary).toBe(expected);
  });

  it('spawns binary detached with unref on launch', async () => {
    const unrefMock = jest.fn();
    const spawnMock = jest.fn().mockReturnValue({
      pid: 4321,
      unref: unrefMock,
    });

    const expected = 'C:\\Users\\test\\AppData\\Local\\Programs\\Zavorth\\apps\\zavorth-desktop\\Zavorth Desktop.exe';
    const adapter = new ElectronDesktopLauncherAdapter({
      platform: 'win32',
      env: { LOCALAPPDATA: 'C:\\Users\\test\\AppData\\Local' },
      fsExistsSync: (p) => p === expected,
      spawnProcess: spawnMock,
    });

    const result = await adapter.launch();
    expect(result.success).toBe(true);
    expect(result.processId).toBe(4321);
    expect(unrefMock).toHaveBeenCalled();
  });
});
