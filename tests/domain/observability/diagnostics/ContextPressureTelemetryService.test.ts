import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import { ContextPressureTelemetryService } from '../../../../src/domain/observability/diagnostics/ContextPressureTelemetryService.js';

describe('ContextPressureTelemetryService', () => {
  let tempDir: string;
  let service: ContextPressureTelemetryService;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-diagnostics-test-'));
    service = new ContextPressureTelemetryService({
      storageDir: tempDir,
      defaultMaxTokens: 10000,
    });
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('records conversational turns and computes context pressure tiers', () => {
    // 2000 tokens out of 10000 => 20% utilization => 'nominal'
    const snap1 = service.recordTurn('sess-1', 1500, 500);
    expect(snap1.utilizationRatio).toBe(0.2);
    expect(snap1.pressureTier).toBe('nominal');
    expect(snap1.compactionRecommended).toBe(false);
    expect(snap1.cumulativeTurns).toBe(1);

    // 8000 tokens out of 10000 => 80% utilization => 'high'
    const snap2 = service.recordTurn('sess-1', 7000, 1000);
    expect(snap2.utilizationRatio).toBe(0.8);
    expect(snap2.pressureTier).toBe('high');
    expect(snap2.compactionRecommended).toBe(true);
    expect(snap2.cumulativeTurns).toBe(2);
    expect(snap2.cumulativeInputTokens).toBe(8500);

    // 9500 tokens out of 10000 => 95% utilization => 'critical'
    const snap3 = service.recordTurn('sess-1', 8500, 1000);
    expect(snap3.utilizationRatio).toBe(0.95);
    expect(snap3.pressureTier).toBe('critical');
    expect(snap3.compactionRecommended).toBe(true);
  });

  it('resets and retrieves diagnostics snapshots', () => {
    service.recordTurn('sess-2', 100, 50);
    expect(service.getSnapshot('sess-2')).toBeDefined();

    service.reset('sess-2');
    expect(service.getSnapshot('sess-2')).toBeNull();
  });
});
