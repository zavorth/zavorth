import { afterAll, describe, expect, test } from '@jest/globals';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { CompanionModeService } from '../../../src/domain/channels/companion/application/services/CompanionModeService.js';
import {
  COMPANION_MODE_EVENT,
  DEFAULT_COMPANION_ENVELOPE,
  CompanionModeTransitionError,
  type CompanionAutonomyEnvelope,
} from '../../../src/domain/channels/companion/contracts/CompanionModeContracts.js';
import type { CompanionEventBusPort } from '../../../src/domain/channels/companion/contracts/CompanionVigilanceContracts.js';

const tempRoots: string[] = [];

function makeStorageRoot(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-companion-mode-'));
  tempRoots.push(dir);
  return dir;
}

function modeFilePath(storageRoot: string): string {
  return path.join(storageRoot, 'mode.json');
}

afterAll(() => {
  for (const dir of tempRoots) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('CompanionModeService (U0)', () => {
  test('missing state file: mode is off and nothing is written', () => {
    const storageRoot = makeStorageRoot();
    const service = new CompanionModeService({ storageRoot });

    expect(service.snapshot().state).toBe('off');
    expect(service.snapshot().updatedBy).toBe('system');
    expect(fs.readdirSync(storageRoot)).toEqual([]);
  });

  test('activate persists the transition and returns the new snapshot', () => {
    const storageRoot = makeStorageRoot();
    const service = new CompanionModeService({
      storageRoot,
      now: () => new Date('2026-10-26T10:00:00.000Z'),
    });

    const snapshot = service.activate('evening session');

    expect(snapshot.state).toBe('active');
    expect(snapshot.updatedAt).toBe('2026-10-26T10:00:00.000Z');
    expect(snapshot.updatedBy).toBe('user');
    expect(snapshot.reason).toBe('evening session');
    expect(snapshot.envelope).toEqual(DEFAULT_COMPANION_ENVELOPE);
    expect(service.snapshot()).toMatchObject({ state: 'active' });
    expect(JSON.parse(fs.readFileSync(modeFilePath(storageRoot), 'utf8'))).toEqual({
      state: 'active',
      updatedAt: '2026-10-26T10:00:00.000Z',
      updatedBy: 'user',
      reason: 'evening session',
    });
  });

  test('pause, resume and exit walk the legal transition chain and persist each step', () => {
    const storageRoot = makeStorageRoot();
    const service = new CompanionModeService({ storageRoot });

    expect(service.activate().state).toBe('active');
    expect(service.pause().state).toBe('paused');
    expect(service.resume().state).toBe('active');
    expect(service.exit().state).toBe('off');
    expect(JSON.parse(fs.readFileSync(modeFilePath(storageRoot), 'utf8')).state).toBe('off');
  });

  test('state survives a fresh service instance over the same storage root', () => {
    const storageRoot = makeStorageRoot();
    new CompanionModeService({
      storageRoot,
      now: () => new Date('2026-10-26T12:00:00.000Z'),
    }).activate();

    const reloaded = new CompanionModeService({ storageRoot });

    expect(reloaded.snapshot().state).toBe('active');
    expect(reloaded.snapshot().updatedAt).toBe('2026-10-26T12:00:00.000Z');
    expect(reloaded.snapshot().updatedBy).toBe('user');
  });

  test('illegal transitions throw the typed error and never touch the durable state', () => {
    const storageRoot = makeStorageRoot();
    const service = new CompanionModeService({ storageRoot });

    expect(() => service.pause()).toThrow(CompanionModeTransitionError);
    expect(() => service.exit()).toThrow(CompanionModeTransitionError);
    expect(fs.existsSync(modeFilePath(storageRoot))).toBe(false);

    service.activate();
    let caught: unknown;
    try {
      service.activate();
    } catch (error: unknown) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(CompanionModeTransitionError);
    expect((caught as CompanionModeTransitionError).from).toBe('active');
    expect((caught as CompanionModeTransitionError).to).toBe('active');
    expect((caught as CompanionModeTransitionError).message).toContain('Illegal companion mode transition');
    expect(() => service.resume()).toThrow(CompanionModeTransitionError);
    expect(JSON.parse(fs.readFileSync(modeFilePath(storageRoot), 'utf8')).state).toBe('active');
  });

  test('corrupt state file: mode is off, no crash, and the file is not rewritten', () => {
    const storageRoot = makeStorageRoot();
    const corrupt = '{ this is not json';
    fs.writeFileSync(modeFilePath(storageRoot), corrupt, 'utf8');

    const service = new CompanionModeService({ storageRoot });

    expect(service.snapshot().state).toBe('off');
    expect(fs.readFileSync(modeFilePath(storageRoot), 'utf8')).toBe(corrupt);
  });

  test('schema-invalid state file: fail-closed to off until a clean transition overwrites it', () => {
    const storageRoot = makeStorageRoot();
    const invalid = JSON.stringify({ state: 'berserk', updatedAt: 'x', updatedBy: 'user' });
    fs.writeFileSync(modeFilePath(storageRoot), invalid, 'utf8');

    const service = new CompanionModeService({ storageRoot });

    expect(service.snapshot().state).toBe('off');
    expect(fs.readFileSync(modeFilePath(storageRoot), 'utf8')).toBe(invalid);
    expect(service.activate().state).toBe('active');
    expect(JSON.parse(fs.readFileSync(modeFilePath(storageRoot), 'utf8'))).toEqual({
      state: 'active',
      updatedAt: service.snapshot().updatedAt,
      updatedBy: 'user',
    });
  });

  test('transition event is emitted with the exact payload, only after the durable write', () => {
    const storageRoot = makeStorageRoot();
    const stateFile = modeFilePath(storageRoot);
    const events: Array<{ type: string; payload?: Record<string, unknown>; fileRawAtEmit: string }> = [];
    const bus: CompanionEventBusPort = {
      emit: (type, payload) => {
        events.push({ type, payload, fileRawAtEmit: fs.readFileSync(stateFile, 'utf8') });
      },
    };
    const service = new CompanionModeService({
      storageRoot,
      bus,
      now: () => new Date('2026-10-26T11:00:00.000Z'),
    });

    const snapshot = service.activate('thea takes the wheel');
    service.pause();

    expect(events).toHaveLength(2);
    expect(events[0].type).toBe(COMPANION_MODE_EVENT);
    expect(events[0].payload).toEqual({
      from: 'off',
      to: 'active',
      updatedBy: 'user',
      reason: 'thea takes the wheel',
      at: '2026-10-26T11:00:00.000Z',
    });
    expect(events[0].fileRawAtEmit).toContain('"active"');
    expect(events[1].type).toBe(COMPANION_MODE_EVENT);
    expect(events[1].payload).toEqual({
      from: 'active',
      to: 'paused',
      updatedBy: 'user',
      at: '2026-10-26T11:00:00.000Z',
    });
    expect(events[1].fileRawAtEmit).toContain('"paused"');
    expect(snapshot.updatedAt).toBe('2026-10-26T11:00:00.000Z');
  });

  test('atomic writes never leave a temporary file behind', () => {
    const storageRoot = makeStorageRoot();
    const service = new CompanionModeService({ storageRoot });

    service.activate();
    expect(fs.readdirSync(storageRoot)).toEqual(['mode.json']);
    service.pause();
    expect(fs.readdirSync(storageRoot)).toEqual(['mode.json']);
    service.exit();
    expect(fs.readdirSync(storageRoot)).toEqual(['mode.json']);
  });

  test('constructor envelope override wins and the snapshot exposes it', () => {
    const storageRoot = makeStorageRoot();
    const envelope: CompanionAutonomyEnvelope = {
      local_write: 'ask',
      local_execute: 'notify',
      external_comm: 'ask',
      monetary: 'auto',
    };
    const service = new CompanionModeService({ storageRoot, envelope });

    expect(service.snapshot().envelope).toEqual(envelope);

    const defaultService = new CompanionModeService({ storageRoot: makeStorageRoot() });
    expect(defaultService.snapshot().envelope).toEqual(DEFAULT_COMPANION_ENVELOPE);
  });

  test('without a bus the service still performs durable transitions', () => {
    const storageRoot = makeStorageRoot();
    const service = new CompanionModeService({ storageRoot });

    expect(service.activate().state).toBe('active');
    expect(JSON.parse(fs.readFileSync(modeFilePath(storageRoot), 'utf8')).state).toBe('active');
  });
});
