/**
 * Parity characterization pins (ADR-058, Fase 1).
 *
 * These tests pin CURRENT successor behavior for the surfaces the parity
 * matrix (docs/migration/parity-matrix.json) tracks as partial/missing, so
 * each future port lands against a recorded baseline instead of an
 * assertion. When a gap closes, flip the pin and regenerate the matrix in
 * the same commit.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  getDesktopSurface,
  listDesktopSurfaces,
  resetDesktopSurfaceRegistryForTests,
} from '@/core/plugins/DesktopSurfaceRegistry';
import {
  registerBuiltinDesktopSurfacePlugins,
  resetBuiltinDesktopSurfacePluginsForTests,
} from '@/core/plugins/BuiltinDesktopSurfacePlugins';
import { CommandPaletteModal } from '@/presentation/shell/CommandPaletteModal';
import { parseMcpInstallDeepLink } from '@/core/marketplace/mcpDeepLink';
import { IPC_CHANNELS } from '../src/core/contracts/IpcContracts.js';

beforeEach(() => {
  resetDesktopSurfaceRegistryForTests();
  resetBuiltinDesktopSurfacePluginsForTests();
});

afterEach(() => {
  resetDesktopSurfaceRegistryForTests();
  resetBuiltinDesktopSurfacePluginsForTests();
});

describe('parity characterization: command-center surface (legacy partial → ported)', () => {
  it('registers a dedicated command-center surface', () => {
    registerBuiltinDesktopSurfacePlugins();

    const surface = getDesktopSurface('command-center');
    expect(surface).not.toBeNull();
    expect(surface?.pluginId).toBe('zavorth.surface.command-center');
    expect(
      listDesktopSurfaces().some((entry) => entry.id === 'command-center'),
    ).toBe(true);
  });

  it('keeps the command palette available as the quick-action surface', () => {
    expect(CommandPaletteModal).toBeDefined();
  });
});

describe('parity characterization: templates IPC contract (cockpit-ui templates)', () => {
  it('pins the four templates channel names', () => {
    expect(IPC_CHANNELS.TEMPLATES_CATALOG).toBe('zavorth:templates:catalog');
    expect(IPC_CHANNELS.TEMPLATES_DETAIL).toBe('zavorth:templates:detail');
    expect(IPC_CHANNELS.TEMPLATES_PLAN).toBe('zavorth:templates:plan');
    expect(IPC_CHANNELS.TEMPLATES_APPLY).toBe('zavorth:templates:apply');
  });
});

describe('parity characterization: MCP install deeplink classification', () => {
  const encodeConfig = (value: unknown) =>
    Buffer.from(JSON.stringify(value), 'utf8').toString('base64url');

  it('classifies a valid http config', () => {
    const result = parseMcpInstallDeepLink({
      name: 'example-server',
      config: encodeConfig({ url: 'https://example.com/mcp' }),
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.request.name).toBe('example-server');
      expect(result.request.transport).toBe('http');
    }
  });

  it('rejects an invalid server name', () => {
    const result = parseMcpInstallDeepLink({
      name: 'bad name!',
      config: encodeConfig({ url: 'https://example.com/mcp' }),
    });
    expect(result).toEqual({ ok: false, error: 'invalid_name' });
  });

  it('rejects a missing config payload', () => {
    const result = parseMcpInstallDeepLink({ name: 'example-server' });
    expect(result).toEqual({ ok: false, error: 'missing_config' });
  });

  it('rejects an oversized config payload before decoding', () => {
    const result = parseMcpInstallDeepLink({
      name: 'example-server',
      config: 'a'.repeat(50_000),
    });
    expect(result).toEqual({ ok: false, error: 'payload_too_large' });
  });
});
