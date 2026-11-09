import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { describe, expect, it, afterEach } from 'vitest';
import {
  readCompanionSettings,
  writeCompanionSettings,
  sanitizeCompanionSettings,
  DEFAULT_COMPANION_SETTINGS,
  DEFAULT_COMPANION_SHORTCUT,
} from './companion-settings';

describe('companion-settings', () => {
  const tempDirs: string[] = [];

  const createTempDir = () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-companion-settings-test-'));
    tempDirs.push(dir);
    return dir;
  };

  afterEach(() => {
    for (const dir of tempDirs) {
      try {
        fs.rmSync(dir, { recursive: true, force: true });
      } catch {
        // Cleanup best effort
      }
    }
    tempDirs.length = 0;
  });

  describe('sanitizeCompanionSettings', () => {
    it('returns defaults for null, undefined, or empty objects', () => {
      expect(sanitizeCompanionSettings(null)).toEqual(DEFAULT_COMPANION_SETTINGS);
      expect(sanitizeCompanionSettings(undefined)).toEqual(DEFAULT_COMPANION_SETTINGS);
      expect(sanitizeCompanionSettings({})).toEqual(DEFAULT_COMPANION_SETTINGS);
    });

    it('normalizes valid shortcut chords and respects enabled flag', () => {
      const sanitized = sanitizeCompanionSettings({
        enabled: false,
        shortcut: 'ctrl+shift+space',
      });

      expect(sanitized).toEqual({
        enabled: false,
        shortcut: 'Ctrl+Shift+Space',
      });
    });

    it('preserves input if accelerator cannot be normalized', () => {
      const sanitized = sanitizeCompanionSettings({
        enabled: true,
        shortcut: 'CustomChord',
      });

      expect(sanitized.shortcut).toBe('CustomChord');
      expect(sanitized.enabled).toBe(true);
    });
  });

  describe('persistence', () => {
    it('returns default settings when file does not exist', () => {
      const dir = createTempDir();
      const settings = readCompanionSettings(dir);

      expect(settings).toEqual(DEFAULT_COMPANION_SETTINGS);
    });

    it('writes and reads back settings reliably', () => {
      const dir = createTempDir();
      const toWrite = {
        enabled: false,
        shortcut: 'Alt+Space',
      };

      const success = writeCompanionSettings(dir, toWrite);
      expect(success).toBe(true);

      const readBack = readCompanionSettings(dir);
      expect(readBack).toEqual(toWrite);
    });

    it('survives corrupted json file by returning defaults', () => {
      const dir = createTempDir();
      const filePath = path.join(dir, 'companion-settings.json');
      fs.writeFileSync(filePath, '{ bad json: true', 'utf8');

      const settings = readCompanionSettings(dir);
      expect(settings).toEqual(DEFAULT_COMPANION_SETTINGS);
    });
  });
});
