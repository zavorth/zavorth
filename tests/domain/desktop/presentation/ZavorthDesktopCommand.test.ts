import {
  parseDesktopCommandArgs,
  printDesktopHelp,
  runZavorthDesktopCommand,
} from '../../../../src/presentation/cli/desktop/ZavorthDesktopCommand';
import { LaunchDesktopUseCase } from '../../../../src/domain/desktop/application/LaunchDesktopUseCase';
import type { IDesktopLauncherPort } from '../../../../src/domain/desktop/domain/ports/IDesktopLauncherPort';

describe('ZavorthDesktopCommand', () => {
  it('parses flags correctly', () => {
    const parsed1 = parseDesktopCommandArgs(['--dev']);
    expect(parsed1.options.dev).toBe(true);
    expect(parsed1.options.wait).toBe(false);
    expect(parsed1.isHelp).toBe(false);

    const parsed2 = parseDesktopCommandArgs(['--wait', '-h']);
    expect(parsed2.options.wait).toBe(true);
    expect(parsed2.isHelp).toBe(true);
  });

  it('prints help and returns 0 exit code', () => {
    const stdoutSpy = jest.spyOn(process.stdout, 'write').mockImplementation(() => true);
    const exitCode = printDesktopHelp();
    expect(exitCode).toBe(0);
    expect(stdoutSpy).toHaveBeenCalledWith(expect.stringContaining('Usage: zavorth desktop'));
    stdoutSpy.mockRestore();
  });

  it('executes desktop command and returns 0 on success', async () => {
    const stdoutSpy = jest.spyOn(process.stdout, 'write').mockImplementation(() => true);

    const mockLauncher: IDesktopLauncherPort = {
      locateDesktopBinary: jest.fn().mockResolvedValue('C:\\Path\\Zavorth.exe'),
      isDevelopmentAvailable: jest.fn().mockResolvedValue(false),
      launch: jest.fn().mockResolvedValue({
        success: true,
        mode: 'installed',
        path: 'C:\\Path\\Zavorth.exe',
        processId: 9999,
        message: 'Started successfully',
      }),
    };

    const useCase = new LaunchDesktopUseCase(mockLauncher);
    const exitCode = await runZavorthDesktopCommand([], useCase);

    expect(exitCode).toBe(0);
    expect(stdoutSpy).toHaveBeenCalledWith(expect.stringContaining('[OK]'));
    stdoutSpy.mockRestore();
  });

  it('returns 1 on failure and logs error', async () => {
    const stdoutSpy = jest.spyOn(process.stdout, 'write').mockImplementation(() => true);
    const stderrSpy = jest.spyOn(process.stderr, 'write').mockImplementation(() => true);

    const mockLauncher: IDesktopLauncherPort = {
      locateDesktopBinary: jest.fn().mockResolvedValue(null),
      isDevelopmentAvailable: jest.fn().mockResolvedValue(false),
      launch: jest.fn(),
    };

    const useCase = new LaunchDesktopUseCase(mockLauncher);
    const exitCode = await runZavorthDesktopCommand([], useCase);

    expect(exitCode).toBe(1);
    expect(stderrSpy).toHaveBeenCalledWith(expect.stringContaining('[Error]'));

    stdoutSpy.mockRestore();
    stderrSpy.mockRestore();
  });
});
