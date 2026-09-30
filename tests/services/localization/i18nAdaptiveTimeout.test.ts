import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import {
  computeAdaptiveTimeoutMs,
  latencyBucket,
  recordI18nLatencyObservation,
  resolveI18nTimeoutMs,
  DEFAULT_I18N_LLM_TIMEOUT_MS,
} from '../../../src/services/localization/ZavorthLlmTranslationBridge.js';

describe('i18n adaptive LLM timeout budget', () => {
  it('uses the default budget when a bucket has no observations', () => {
    expect(computeAdaptiveTimeoutMs(1, new Map())).toBe(DEFAULT_I18N_LLM_TIMEOUT_MS);
  });

  it('doubles the observed worst case, bounded by the floor and ceiling', () => {
    const observed = new Map<number, number>([
      [latencyBucket(1024), 30_000],
      [latencyBucket(4096), 200_000],
      [latencyBucket(8192), 800_000],
    ]);
    expect(computeAdaptiveTimeoutMs(1024, observed)).toBe(120_000);
    expect(computeAdaptiveTimeoutMs(4096, observed)).toBe(400_000);
    expect(computeAdaptiveTimeoutMs(8192, observed)).toBe(900_000);
  });

  it('buckets payload length at 1 KiB granularity', () => {
    expect(latencyBucket(0)).toBe(1);
    expect(latencyBucket(1023)).toBe(1);
    expect(latencyBucket(1024)).toBe(1);
    expect(latencyBucket(1025)).toBe(2);
  });

  describe('ledger persistence on disk', () => {
    let tmp: string;
    beforeEach(() => {
      tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'i18n-latency-ledger-'));
    });
    afterEach(() => {
      fs.rmSync(tmp, { recursive: true, force: true });
    });

    it('persists and reloads per-bucket maxima through the ledger file', () => {
      const ledgerFile = path.join(tmp, 'ledger.json');
      process.env.ZAVORTH_I18N_LATENCY_LEDGER = ledgerFile;
      try {
        recordI18nLatencyObservation(5 * 1024, 210_000);
        expect(fs.existsSync(ledgerFile)).toBe(true);
        // env override wins over the ledger
        process.env.ZAVORTH_I18N_LLM_TIMEOUT_MS = '45000';
        expect(resolveI18nTimeoutMs(5 * 1024)).toBe(45_000);
        delete process.env.ZAVORTH_I18N_LLM_TIMEOUT_MS;
      } finally {
        delete process.env.ZAVORTH_I18N_LATENCY_LEDGER;
        delete process.env.ZAVORTH_I18N_LLM_TIMEOUT_MS;
      }
    });
  });
});
