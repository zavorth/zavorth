// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  isWslBridgeActive,
  parseDefaultDistro,
  resolveLocalReadPath,
  resolvePickerDefaultPath,
  setActiveGatewayProfile,
  setWslBridgeProfileState,
  windowsPathToWslPath,
  wslPathToWindowsPath,
  wslPosixToWindowsAccessible,
} from '../electron/services/WslPathBridgeService.js';

afterEach(() => {
  setWslBridgeProfileState('default', true);
  setActiveGatewayProfile('default');
});

describe('existing reverse translations stay intact', () => {
  it('converts windows paths to wsl mounts and back', () => {
    expect(windowsPathToWslPath('C:\\Users\\a\\proj')).toBe('/mnt/c/Users/a/proj');
    expect(wslPathToWindowsPath('/mnt/c/Users/a/proj')).toBe('C:\\Users\\a\\proj');
  });
});

describe('parseDefaultDistro', () => {
  it('strips NUL bytes and takes the first entry', () => {
    const raw = 'U\0b\0u\0n\0t\0u\0\r\nDocker-Desktop\r\n';
    expect(parseDefaultDistro(raw)).toBe('Ubuntu');
    expect(parseDefaultDistro('  \r\n')).toBeNull();
  });
});

describe('wslPosixToWindowsAccessible', () => {
  const deps = { existsSync: () => false, resolveDistro: () => 'Ubuntu' };

  it('maps drvfs mounts to drive letters', () => {
    expect(wslPosixToWindowsAccessible('/mnt/c/Users/a', undefined, deps)).toBe('C:\\Users\\a');
    expect(wslPosixToWindowsAccessible('/mnt/d', undefined, deps)).toBe('D:\\');
  });

  it('maps other POSIX paths to the UNC distro share', () => {
    expect(wslPosixToWindowsAccessible('/home/user/proj', undefined, deps)).toBe('\\\\wsl.localhost\\Ubuntu\\home\\user\\proj');
  });

  it('passes windows and relative paths through untouched', () => {
    expect(wslPosixToWindowsAccessible('C:\\Users\\a', undefined, deps)).toBe('C:\\Users\\a');
    expect(wslPosixToWindowsAccessible('relative/path', undefined, deps)).toBe('relative/path');
  });

  it('falls back to the legacy UNC base when only it exists', () => {
    const legacyOnly = { existsSync: (p: string) => p.startsWith('\\\\wsl$\\'), resolveDistro: () => 'Ubuntu' };
    expect(wslPosixToWindowsAccessible('/home/user', undefined, legacyOnly)).toBe('\\\\wsl$\\Ubuntu\\home\\user');
  });
});

describe('per-profile gating', () => {
  it('picker and read paths skip the bridge for inactive profiles', () => {
    setWslBridgeProfileState('remote', false);
    expect(isWslBridgeActive('remote')).toBe(false);
    expect(isWslBridgeActive('default')).toBe(true);
    expect(resolvePickerDefaultPath('/home/user/proj', undefined, 'remote')).toBe('/home/user/proj');
    expect(resolveLocalReadPath('/home/user/proj', undefined, 'remote')).toBe('/home/user/proj');
  });

  it('picker default translates only absolute POSIX paths when active', () => {
    const original = process.platform;
    Object.defineProperty(process, 'platform', { value: 'win32' });
    try {
      expect(resolvePickerDefaultPath('C:\\work', undefined, 'default')).toBe('C:\\work');
      expect(resolvePickerDefaultPath(undefined, undefined, 'default')).toBeUndefined();
      const translated = resolvePickerDefaultPath('/mnt/c/work', undefined, 'default', {
        existsSync: () => false,
        resolveDistro: () => 'Ubuntu',
      });
      expect(translated).toBe('C:\\work');
    } finally {
      Object.defineProperty(process, 'platform', { value: original });
    }
  });

  it('active profile selection routes legacy callers', () => {
    setWslBridgeProfileState('other', false);
    setActiveGatewayProfile('other');
    expect(isWslBridgeActive()).toBe(false);
    setActiveGatewayProfile('default');
    expect(isWslBridgeActive()).toBe(true);
  });
});

describe('distro exec seam', () => {
  it('resolveDefaultWslDistro parses wsl.exe output through the injected exec', async () => {
    const { resolveDefaultWslDistro } = await import('../electron/services/WslPathBridgeService.js');
    const exec = vi.fn(() => 'Debian\r\nUbuntu\r\n');
    expect(resolveDefaultWslDistro({ exec: exec as never, isWindows: true })).toBe('Debian');
  });
});
