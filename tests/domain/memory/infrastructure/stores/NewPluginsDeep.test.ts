import fs from 'fs';
import os from 'os';
import path from 'path';
import { MemorySupermemoryService } from '../../../../../src/domain/memory/infrastructure/stores/MemorySupermemoryService';
import { MemoryByteroverService } from '../../../../../src/domain/memory/infrastructure/stores/MemoryByteroverService';
import { MemoryHindsightService } from '../../../../../src/domain/memory/infrastructure/stores/MemoryHindsightService';
import { MemoryHolographicService } from '../../../../../src/domain/memory/infrastructure/stores/MemoryHolographicService';
import { MemoryRetainDBService } from '../../../../../src/domain/memory/infrastructure/stores/MemoryRetainDBService';
import { CompanionIOSService } from '../../../../../src/domain/channels/companion/CompanionIOSService';
import { CompanionAndroidService } from '../../../../../src/domain/channels/companion/CompanionAndroidService';

const tmpDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'plugin-deep-'));

describe('MemorySupermemoryService', () => {
  let svc: MemorySupermemoryService;
  let dir: string;
  beforeEach(() => { dir = tmpDir(); svc = new MemorySupermemoryService({ storageDir: dir }); });
  afterEach(() => { fs.rmSync(dir, { recursive: true, force: true }); });

  it('creates instance', () => { expect(svc).toBeDefined(); });
  it('stores a memory', () => { const r = svc.store('TypeScript is great'); expect(r).toBeTruthy(); });
  it('recalls by query', () => { svc.store('TypeScript is great'); const r = svc.retrieveAsString('TypeScript'); expect(r).toContain('TypeScript'); });
  it('gets stats', () => { svc.store('test'); const r = svc.getStats(); expect(r).toBeTruthy(); });
  it('consolidates memories', () => { svc.store('a'); svc.store('b'); const r = svc.consolidate(); expect(r).toBeTruthy(); });
});

describe('MemoryByteroverService', () => {
  let svc: MemoryByteroverService;
  let dir: string;
  beforeEach(() => { dir = tmpDir(); svc = new MemoryByteroverService({ storageDir: dir }); });
  afterEach(() => { fs.rmSync(dir, { recursive: true, force: true }); });

  it('creates instance', () => { expect(svc).toBeDefined(); });
  it('stores a memory', () => { const r = svc.store('User prefers dark mode', { category: 'preference' }); expect(r).toBeTruthy(); });
  it('recalls by query', () => { svc.store('User prefers dark mode'); const r = svc.retrieveAsString('dark mode'); expect(r).toContain('dark'); });
  it('gets stats', () => { svc.store('test'); const r = svc.getStats(); expect(r).toBeTruthy(); });
});

describe('MemoryHindsightService', () => {
  let svc: MemoryHindsightService;
  let dir: string;
  beforeEach(() => { dir = tmpDir(); svc = new MemoryHindsightService({ storageDir: dir }); });
  afterEach(() => { fs.rmSync(dir, { recursive: true, force: true }); });

  it('creates instance', () => { expect(svc).toBeDefined(); });
  it('records a decision', () => {
    const r = svc.recordDecision('Database choice', 'storage layer', ['postgres', 'sqlite'], 'postgres', 'concurrency needs');
    expect(r).toBeTruthy();
  });
  it('recommends only after outcomes are recorded', () => {
    const id = svc.recordDecision('Database choice', 'storage layer', ['postgres', 'sqlite'], 'postgres', 'concurrency needs');
    // No outcome yet → the service honestly declines to recommend.
    expect(svc.getRecommendation('storage layer', ['postgres', 'sqlite'])).toBeNull();
    svc.recordOutcome(id, 'Worked well under load', 0.9);
    const r = svc.getRecommendationAsString('storage layer', ['postgres', 'sqlite']);
    expect(r).toBeTruthy();
  });
  it('gets stats', () => { const r = svc.getStats(); expect(r).toBeTruthy(); });
});

describe('MemoryHolographicService', () => {
  let svc: MemoryHolographicService;
  let dir: string;
  beforeEach(() => { dir = tmpDir(); svc = new MemoryHolographicService({ storageDir: dir }); });
  afterEach(() => { fs.rmSync(dir, { recursive: true, force: true }); });

  it('creates instance', () => { expect(svc).toBeDefined(); });
  it('stores memory', () => { const r = svc.store('Meeting at 3pm', { topic: 'schedule' }); expect(r).toBeTruthy(); });
  it('recalls by query', () => { svc.store('Meeting at 3pm', { topic: 'schedule', context: 'work' }); const r = svc.retrieveByQueryString('schedule'); expect(r).toContain('Meeting'); });
  it('gets stats', () => { const r = svc.getStats(); expect(r).toBeTruthy(); });
});

describe('MemoryRetainDBService', () => {
  let svc: MemoryRetainDBService;
  let dir: string;
  beforeEach(() => { dir = tmpDir(); svc = new MemoryRetainDBService({ storageDir: dir }); });
  afterEach(() => { fs.rmSync(dir, { recursive: true, force: true }); });

  it('creates instance', () => { expect(svc).toBeDefined(); });
  it('stores with retention', () => { const r = svc.store('Temp data', { category: 'event' }); expect(r).toBeTruthy(); });
  it('recalls stored data', () => { svc.store('Temp data'); const r = svc.retrieveAsString('Temp'); expect(r).toContain('Temp'); });
  it('gets stats', () => { const r = svc.getStats(); expect(r).toBeTruthy(); });
});

describe('CompanionIOSService', () => {
  let svc: CompanionIOSService;
  let dir: string;
  beforeEach(() => { dir = tmpDir(); svc = new CompanionIOSService({ storageDir: dir }); });
  afterEach(() => { fs.rmSync(dir, { recursive: true, force: true }); });

  it('creates instance', () => { expect(svc).toBeDefined(); });
  it('has getStats method', () => { expect(typeof svc.getStats).toBe('function'); });
});

describe('CompanionAndroidService', () => {
  let svc: CompanionAndroidService;
  let dir: string;
  beforeEach(() => { dir = tmpDir(); svc = new CompanionAndroidService({ storageDir: dir }); });
  afterEach(() => { fs.rmSync(dir, { recursive: true, force: true }); });

  it('creates instance', () => { expect(svc).toBeDefined(); });
  it('has getStats method', () => { expect(typeof svc.getStats).toBe('function'); });
});
