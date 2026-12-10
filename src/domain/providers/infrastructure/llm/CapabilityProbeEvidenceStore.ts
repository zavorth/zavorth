/**
 * Persisted store for `probe` capability evidence.
 *
 * Live probes (provider canaries) are the only evidence source that proves a
 * capability against the real upstream. When one passes, the observed fact is
 * recorded here so the canonical route resolver can back capability values
 * with source `probe` instead of adapter guesses. Entries expire on a TTL —
 * a probe proves what was true recently, not forever.
 */

import fs from 'fs';
import path from 'path';
import type { CapabilityEvidence } from '../../../../contracts/runtime/model/index.js';
import { logger } from '../../../../logger.js';

export type ProbeEvidenceInput = {
  providerId: string;
  modelId: string;
  protocol: string;
  capability: string;
  value: boolean | string | number;
  confidence?: number;
  ttlMs?: number;
};

type ProbeRecord = {
  value: boolean | string | number;
  confidence: number;
  observedAtMs: number;
  expiresAtMs: number;
};

type PersistedProbes = Record<string, ProbeRecord>;

const DEFAULT_PROBE_TTL_MS = 24 * 60 * 60 * 1000;
const DEFAULT_PROBE_CONFIDENCE = 0.95;
const STATE_FILE_RELATIVE = path.join('data', 'runtime', 'model-capability-probes.json');

function findProjectRootCwd(): string {
  const cwd = process.cwd();
  if (fs.existsSync(path.join(cwd, 'data'))) {
    return cwd;
  }
  return path.resolve(cwd);
}

export class CapabilityProbeEvidenceStore {
  private static instance: CapabilityProbeEvidenceStore | null = null;

  private readonly records = new Map<string, ProbeRecord>();
  private readonly stateFilePath: string | null;
  private readonly now: () => Date;

  constructor(runtime: {
    stateFilePath?: string | null;
    now?: () => Date;
  } = {}) {
    this.stateFilePath = runtime.stateFilePath === null
      ? null
      : runtime.stateFilePath
        || process.env.ZAVORTH_CAPABILITY_PROBE_FILE
        || path.join(findProjectRootCwd(), STATE_FILE_RELATIVE);
    this.now = runtime.now ?? (() => new Date());
    this.loadPersistedState();
  }

  public static getInstance(runtime?: {
    stateFilePath?: string | null;
    now?: () => Date;
  }): CapabilityProbeEvidenceStore {
    if (!CapabilityProbeEvidenceStore.instance) {
      CapabilityProbeEvidenceStore.instance = new CapabilityProbeEvidenceStore(runtime);
    }
    return CapabilityProbeEvidenceStore.instance;
  }

  public static resetForTests(): void {
    CapabilityProbeEvidenceStore.instance = null;
  }

  public record(input: ProbeEvidenceInput): void {
    const nowMs = this.now().getTime();
    this.records.set(this.keyFor(input), {
      value: input.value,
      confidence: input.confidence ?? DEFAULT_PROBE_CONFIDENCE,
      observedAtMs: nowMs,
      expiresAtMs: nowMs + (input.ttlMs ?? DEFAULT_PROBE_TTL_MS),
    });
    this.persistToDisk();
  }

  /** Fresh probe evidence for a provider+model+protocol, expired entries dropped. */
  public evidenceFor(providerId: string, modelId: string, protocol: string): CapabilityEvidence[] {
    const nowMs = this.now().getTime();
    const prefix = `${providerId.toLowerCase()}|${modelId.toLowerCase()}|${protocol.toLowerCase()}|`;
    const evidence: CapabilityEvidence[] = [];
    for (const [key, record] of this.records.entries()) {
      if (!key.startsWith(prefix)) {
        continue;
      }
      if (record.expiresAtMs <= nowMs) {
        this.records.delete(key);
        continue;
      }
      evidence.push({
        capability: key.slice(prefix.length),
        value: record.value,
        source: 'probe',
        confidence: record.confidence,
        observedAt: new Date(record.observedAtMs).toISOString(),
        expiresAt: new Date(record.expiresAtMs).toISOString(),
      });
    }
    return evidence;
  }

  private keyFor(input: ProbeEvidenceInput): string {
    return [
      input.providerId.toLowerCase(),
      input.modelId.toLowerCase(),
      input.protocol.toLowerCase(),
      input.capability,
    ].join('|');
  }

  private persistToDisk(): void {
    if (!this.stateFilePath) {
      return;
    }
    try {
      const payload: PersistedProbes = {};
      for (const [key, record] of this.records.entries()) {
        payload[key] = { ...record };
      }
      fs.mkdirSync(path.dirname(this.stateFilePath), { recursive: true });
      const tempPath = `${this.stateFilePath}.tmp`;
      fs.writeFileSync(tempPath, JSON.stringify(payload, null, 2), 'utf8');
      fs.renameSync(tempPath, this.stateFilePath);
    } catch (error) { logger.debug('Persistence is best-effort; in-memory evidence keeps serving the process.', error); }
  }

  private loadPersistedState(): void {
    if (!this.stateFilePath || !fs.existsSync(this.stateFilePath)) {
      return;
    }
    try {
      const parsed = JSON.parse(fs.readFileSync(this.stateFilePath, 'utf8')) as Partial<PersistedProbes>;
      for (const [key, record] of Object.entries(parsed)) {
        if (record && typeof record.observedAtMs === 'number' && typeof record.expiresAtMs === 'number') {
          this.records.set(key, { ...record });
        }
      }
    } catch (error) { logger.debug('Corrupt file is ignored; the store starts fresh.', error); }
  }
}
