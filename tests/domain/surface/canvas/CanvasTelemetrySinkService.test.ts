import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  CanvasTelemetrySinkService,
  getCanvasTelemetrySink,
} from '../../../../src/domain/surface/canvas/CanvasTelemetrySinkService.js';
import type {
  CanvasConsoleEntry,
} from '../../../../src/domain/surface/canvas/infrastructure/telemetry/CanvasRuntimeTelemetryBridge.js';

function consoleEntry(
  level: CanvasConsoleEntry['level'],
  message: string,
  timestamp: number,
): CanvasConsoleEntry {
  return { level, message, timestamp };
}

describe('CanvasTelemetrySinkService', () => {
  it('rejects invalid entries and counts only schema-valid ones', () => {
    const sink = new CanvasTelemetrySinkService();
    const mixed = [
      consoleEntry('log', 'valid entry', 100),
      { level: 'verbose', message: 'unknown level', timestamp: 101 },
      { message: 'missing level', timestamp: 102 },
      { level: 'error', message: 'missing timestamp' },
      null,
      'not an object',
    ] as unknown as CanvasConsoleEntry[];

    expect(sink.ingest(mixed)).toBe(1);
    expect(sink.recurrences(1)).toHaveLength(1);
    expect(sink.recurrences(1)[0]?.signature).toBe('log:valid entry');
  });

  it('groups recurrences by level + normalized message (trim + collapsed whitespace)', () => {
    const sink = new CanvasTelemetrySinkService();
    const accepted = sink.ingest([
      consoleEntry('error', '  widget   failed ', 100),
      consoleEntry('error', 'widget\t\nfailed', 101),
      consoleEntry('error', 'widget failed', 102),
      consoleEntry('warn', 'widget failed', 103),
    ]);

    expect(accepted).toBe(4);

    // With the default threshold of 2 only the 3x error group recurs.
    const recurrences = sink.recurrences(2);
    expect(recurrences).toHaveLength(1);

    const errorGroup = recurrences.find((group) => group.signature === 'error:widget failed');
    expect(errorGroup).toBeDefined();
    expect(errorGroup?.count).toBe(3);
    expect(errorGroup?.lastTimestamp).toBe(102);
    expect(errorGroup?.sample.level).toBe('error');
    expect(errorGroup?.sample.message).toBe('widget failed');

    // The same normalized message under a different level stays separate.
    const singleOccurrence = sink.recurrences(1);
    expect(singleOccurrence).toHaveLength(2);
    const warnGroup = singleOccurrence.find((group) => group.signature === 'warn:widget failed');
    expect(warnGroup?.count).toBe(1);
  });

  it('sorts recurrences by count descending and honors the threshold', () => {
    const sink = new CanvasTelemetrySinkService();
    sink.ingest([
      consoleEntry('info', 'once only', 10),
      consoleEntry('warn', 'twice', 20),
      consoleEntry('warn', 'twice', 21),
      consoleEntry('error', 'thrice', 30),
      consoleEntry('error', 'thrice', 31),
      consoleEntry('error', 'thrice', 32),
    ]);

    const defaultThreshold = sink.recurrences();
    expect(defaultThreshold.map((group) => group.count)).toEqual([3, 2]);

    const higherThreshold = sink.recurrences(3);
    expect(higherThreshold).toHaveLength(1);
    expect(higherThreshold[0]?.signature).toBe('error:thrice');

    const singleOccurrence = sink.recurrences(1);
    expect(singleOccurrence.map((group) => group.count)).toEqual([3, 2, 1]);
  });

  it('clears the in-memory groups', () => {
    const sink = new CanvasTelemetrySinkService();
    sink.ingest([consoleEntry('log', 'clearable', 1), consoleEntry('log', 'clearable', 2)]);
    expect(sink.recurrences(2)).toHaveLength(1);

    sink.clear();
    expect(sink.recurrences(1)).toEqual([]);
  });

  it('round-trips entries through the JSONL persistence log across instances', () => {
    const persistDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-canvas-telemetry-'));
    try {
      const writer = new CanvasTelemetrySinkService({ persistDir });
      expect(
        writer.ingest([
          consoleEntry('error', 'persisted boom', 1000),
          consoleEntry('error', 'persisted boom', 1001),
          consoleEntry('log', 'persisted once', 1002),
        ]),
      ).toBe(3);

      // A fresh instance rehydrates its groups from the JSONL log.
      const reader = new CanvasTelemetrySinkService({ persistDir });
      const recurrences = reader.recurrences(2);
      expect(recurrences).toHaveLength(1);
      expect(recurrences[0]?.signature).toBe('error:persisted boom');
      expect(recurrences[0]?.count).toBe(2);

      // clear() removes both the memory and the persisted log.
      reader.clear();
      const afterClear = new CanvasTelemetrySinkService({ persistDir });
      expect(afterClear.recurrences(1)).toEqual([]);
      expect(fs.existsSync(path.join(persistDir, 'entries.jsonl'))).toBe(false);
    } finally {
      fs.rmSync(persistDir, { recursive: true, force: true });
    }
  });

  it('exposes a memory-only module singleton', () => {
    const first = getCanvasTelemetrySink();
    const second = getCanvasTelemetrySink();
    expect(first).toBe(second);
    expect(first.ingest([consoleEntry('log', 'singleton entry', 1)])).toBe(1);
  });

  it('keeps a degraded (null) persistDir memory only', () => {
    const sink = new CanvasTelemetrySinkService({ persistDir: null });
    expect(sink.ingest([consoleEntry('log', 'memory only', 5)])).toBe(1);
    expect(sink.recurrences(1)).toHaveLength(1);
  });
});
