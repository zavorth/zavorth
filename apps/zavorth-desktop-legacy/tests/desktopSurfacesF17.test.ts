import { describe, expect, it } from 'vitest';
import {
  PALETTE_INPUT_KEY,
  loadPaletteInput,
  savePaletteInput,
} from '../src/overlays/CommandPalette';
import { buildSettingsModules, flattenSettingsModules } from '../src/settings/settingsModules';
import {
  deriveActivityCatchUpSnapshot,
  type DesktopReceipt,
} from '../src/desktop-state/receiptsLedger';

function memoryStorage(seed: Record<string, string> = {}): Storage {
  const store = new Map<string, string>(Object.entries(seed));
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  } as Storage;
}

describe('F17.3 Desktop Surfaces & Interactions', () => {
  describe('CommandPalette composition preservation', () => {
    it('uses canonical storage key for unsubmitted input', () => {
      expect(PALETTE_INPUT_KEY).toBe('zvd:palette-input');
    });

    it('returns empty string when storage is empty or null', () => {
      expect(loadPaletteInput(null)).toBe('');
      expect(loadPaletteInput(memoryStorage())).toBe('');
    });

    it('preserves unsubmitted draft across page refresh simulation', () => {
      const storage = memoryStorage();
      savePaletteInput('/review file.ts', storage);

      // Reload simulation:
      const restored = loadPaletteInput(storage);
      expect(restored).toBe('/review file.ts');

      // Clear after execution
      savePaletteInput('', storage);
      expect(loadPaletteInput(storage)).toBe('');
    });
  });

  describe('Settings typography search indexing', () => {
    it('indexes typography, font, and font size in general settings', () => {
      const groups = buildSettingsModules({ audience: 'personal' });
      const flat = flattenSettingsModules(groups);
      const general = flat.find((m) => m.id === 'general');

      expect(general).toBeDefined();
      expect(general?.keywords).toContain('typography');
      expect(general?.keywords).toContain('font');
      expect(general?.keywords).toContain('font size');
    });

    it('indexes typography in power/developer settings audience as well', () => {
      const groups = buildSettingsModules({ audience: 'power' });
      const flat = flattenSettingsModules(groups);
      const general = flat.find((m) => m.id === 'general');

      expect(general).toBeDefined();
      expect(general?.keywords).toContain('typography');
    });
  });

  describe('Activity catch-up snapshot derived from ledger', () => {
    it('summarizes receipts, active sessions, and counts by kind', () => {
      const receipts: DesktopReceipt[] = [
        {
          id: 'rcpt-1',
          kind: 'approval',
          title: 'Approved file write',
          summary: 'Wrote src/index.ts',
          status: 'ok',
          at: '2026-09-17T02:00:00.000Z',
          sessionId: 'sess-alpha',
        },
        {
          id: 'rcpt-2',
          kind: 'chat',
          title: 'Turn completed',
          summary: 'Model finished response',
          status: 'ok',
          at: '2026-09-17T02:05:00.000Z',
          sessionId: 'sess-beta',
        },
        {
          id: 'rcpt-3',
          kind: 'runtime',
          title: 'Kernel boot',
          summary: 'Local daemon running',
          status: 'info',
          at: '2026-09-17T01:50:00.000Z',
          sessionId: null,
        },
      ];

      const snapshot = deriveActivityCatchUpSnapshot(receipts, () => '2026-09-17T02:10:00.000Z');

      expect(snapshot.totalEvents).toBe(3);
      expect(snapshot.activeSessions).toContain('sess-alpha');
      expect(snapshot.activeSessions).toContain('sess-beta');
      expect(snapshot.countsByKind.approval).toBe(1);
      expect(snapshot.countsByKind.chat).toBe(1);
      expect(snapshot.countsByKind.runtime).toBe(1);
      expect(snapshot.countsByKind.system).toBe(0);
      expect(snapshot.latestReceiptAt).toBe('2026-09-17T02:05:00.000Z');
      expect(snapshot.generatedAt).toBe('2026-09-17T02:10:00.000Z');
    });
  });
});
