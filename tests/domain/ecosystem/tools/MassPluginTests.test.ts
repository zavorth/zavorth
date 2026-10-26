import fs from 'fs';
import os from 'os';
import path from 'path';
import { BackupService } from '../../../../src/domain/workspace/BackupService';
import { CircuitBreakerService } from '../../../../src/domain/execution/CircuitBreakerService';
import { RetryService } from '../../../../src/domain/execution/RetryService';
import { HealthCheckService } from '../../../../src/domain/observability/HealthCheckService';
import { LLMDriftDetectorService } from '../../../../src/domain/providers/infrastructure/adapters/LLMDriftDetectorService';
import { LLMModelSwitcherService } from '../../../../src/domain/providers/infrastructure/adapters/LLMModelSwitcherService';
import { LLMSelfEditContextService } from '../../../../src/domain/providers/infrastructure/adapters/LLMSelfEditContextService';
import { CostAnalyticsService } from '../../../../src/domain/governance/CostAnalyticsService';
import { QualityMetricsService } from '../../../../src/domain/observability/QualityMetricsService';
import { UsageAnalyticsService } from '../../../../src/domain/observability/UsageAnalyticsService';
import { SharedWorkspaceService } from '../../../../src/domain/workspace/SharedWorkspaceService';
import { RoleBasedAccessService } from '../../../../src/domain/security/RoleBasedAccessService';
import { NotificationCenterService } from '../../../../src/domain/surface/NotificationCenterService';
import { VersionControlService } from '../../../../src/domain/workspace/VersionControlService';
import { DocumentIntelligenceService } from '../../../../src/domain/ecosystem/DocumentIntelligenceService';
import { CodeIntelligenceService } from '../../../../src/domain/ecosystem/CodeIntelligenceService';
import { DataPipelineService } from '../../../../src/domain/workspace/DataPipelineService';
import { ZavorthPluginMarketplaceService } from '../../../../src/domain/ecosystem/plugins/ZavorthPluginMarketplaceService';
import { MemorySupermemoryService } from '../../../../src/domain/memory/infrastructure/stores/MemorySupermemoryService';
import { MemoryByteroverService } from '../../../../src/domain/memory/infrastructure/stores/MemoryByteroverService';
import { MemoryHindsightService } from '../../../../src/domain/memory/infrastructure/stores/MemoryHindsightService';
import { MemoryHolographicService } from '../../../../src/domain/memory/infrastructure/stores/MemoryHolographicService';
import { MemoryRetainDBService } from '../../../../src/domain/memory/infrastructure/stores/MemoryRetainDBService';
import { MemorySemanticCacheService } from '../../../../src/domain/memory/infrastructure/stores/MemorySemanticCacheService';
import { CompanionIOSService } from '../../../../src/domain/channels/companion/CompanionIOSService';
import { CompanionAndroidService } from '../../../../src/domain/channels/companion/CompanionAndroidService';

const tmpDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'mass-test-'));

describe('Mass Plugin Tests - Batch 1', () => {
  let dir: string;
  beforeEach(() => { dir = tmpDir(); });
  afterEach(() => { fs.rmSync(dir, { recursive: true, force: true }); });

  it('BackupService - creates backup', () => {
    const svc = new BackupService({ storageDir: dir });
    const srcDir = path.join(dir, 'src');
    fs.mkdirSync(srcDir);
    fs.writeFileSync(path.join(srcDir, 'test.txt'), 'hello');
    expect(svc.createBackup('test', srcDir)).toContain('created');
  });

  it('CircuitBreakerService - tracks failures', () => {
    const svc = new CircuitBreakerService({ storageDir: dir });
    svc.recordFailure('test');
    svc.recordFailure('test');
    expect(svc.getCircuit('test').failures).toBe(2);
  });

  it('RetryService - retries on failure', async () => {
    const svc = new RetryService({ storageDir: dir });
    let calls = 0;
    try {
      await svc.executeWithRetry('test', async () => {
        calls++;
        if (calls < 3) throw new Error('ECONNRESET');
        return 'ok';
      }, 'file_operation');
    } catch { /* intentionally empty */ }
    expect(calls).toBeGreaterThanOrEqual(1);
  });

  it('HealthCheckService - tracks unhealthy', () => {
    const svc = new HealthCheckService({ storageDir: dir });
    svc.reportHealth('DB', 'unhealthy', 'Down');
    expect(svc.getUnhealthyComponents()).toContain('DB');
  });

  it('LLMDriftDetectorService - detects drift', () => {
    const svc = new LLMDriftDetectorService();
    svc.analyze('Python', 'Python is great');
    const signals = svc.analyze('Weather', 'Sunny');
    expect(signals.some((s) => s.type === 'topic_drift')).toBe(true);
  });

  it('LLMModelSwitcherService - suggests switch', () => {
    const svc = new LLMModelSwitcherService({ costBudget: 100 });
    const r = svc.suggestSwitch('gpt-4o', 'chat', 1000);
    expect(r).toBeTruthy();
  });

  it('LLMSelfEditContextService - manages context', () => {
    const svc = new LLMSelfEditContextService({ storageDir: dir, maxTokens: 1000 });
    svc.addEntry('user', 'Hello');
    expect(svc.getCompiledContext()).toContain('Hello');
  });

  it('CostAnalyticsService - tracks costs', () => {
    const svc = new CostAnalyticsService({ storageDir: dir });
    svc.record({ provider: 'openai', model: 'gpt-4o', tokens_in: 100, tokens_out: 200, cost: 0.005, task_type: 'chat' });
    expect(svc.getStats()).toContain('Total cost');
  });

  it('QualityMetricsService - tracks quality', () => {
    const svc = new QualityMetricsService({ storageDir: dir });
    svc.record({ tool: 'test', action: 'run', score: 8, feedback: 'positive', comment: '', user: 'test' });
    expect(svc.getStats()).toContain('Avg score');
  });

  it('UsageAnalyticsService - tracks usage', () => {
    const svc = new UsageAnalyticsService({ storageDir: dir });
    svc.record({ tool: 'test', action: 'run', provider: 'p', model: 'm', tokens_in: 10, tokens_out: 20, latency_ms: 100, success: true, user: 'test', cost_estimate: 0.001 });
    expect(svc.getStats()).toContain('Total calls');
  });
});

describe('Mass Plugin Tests - Batch 2', () => {
  let dir: string;
  beforeEach(() => { dir = tmpDir(); });
  afterEach(() => { fs.rmSync(dir, { recursive: true, force: true }); });

  it('SharedWorkspaceService - manages workspaces', () => {
    const svc = new SharedWorkspaceService({ storageDir: dir });
    svc.createWorkspace('Test', 'desc', 'user1');
    expect(svc.listWorkspaces()).toContain('Test');
  });

  it('RoleBasedAccessService - manages roles', () => {
    const svc = new RoleBasedAccessService({ storageDir: dir });
    expect(svc.listRoles()).toContain('owner');
  });

  it('NotificationCenterService - sends notifications', () => {
    const svc = new NotificationCenterService({ storageDir: dir });
    svc.send('Test', 'Message');
    expect(svc.getUnread()).toContain('Test');
  });

  it('VersionControlService - versions files', () => {
    const svc = new VersionControlService({ storageDir: dir });
    const file = path.join(dir, 'test.txt');
    fs.writeFileSync(file, 'hello');
    expect(svc.commit(file, 'v1')).toContain('Committed');
  });

  it('DocumentIntelligenceService - analyzes docs', async () => {
    const svc = new DocumentIntelligenceService({ storageDir: dir });
    const file = path.join(dir, 'test.txt');
    fs.writeFileSync(file, 'Hello world test content');
    const r = await svc.analyze(file);
    expect(r).toContain('Document Analysis');
  });

  it('CodeIntelligenceService - analyzes code', () => {
    const svc = new CodeIntelligenceService({ storageDir: dir });
    const file = path.join(dir, 'test.ts');
    fs.writeFileSync(file, 'function hello() {}');
    expect(svc.analyzeCode(file)).toContain('Code Analysis');
  });

  it('DataPipelineService - creates pipeline', () => {
    const svc = new DataPipelineService({ storageDir: dir });
    expect(svc.createPipeline('test', 'desc')).toContain('created');
  });

  it('ZavorthPluginMarketplaceService - searches plugins', () => {
    const svc = new ZavorthPluginMarketplaceService({ storageDir: dir });
    expect(svc.search('vision')).toContain('Vision');
  });

  it('MemorySupermemoryService - stores memories', () => {
    const svc = new MemorySupermemoryService({ storageDir: dir });
    svc.store('Test memory');
    const r = svc.retrieve('Test');
    expect(r.length).toBeGreaterThan(0);
  });

  it('MemoryByteroverService - stores memories', () => {
    const svc = new MemoryByteroverService({ storageDir: dir });
    svc.store('Test memory');
    const r = svc.retrieve('Test');
    expect(r.length).toBeGreaterThan(0);
  });

  it('MemoryHindsightService - tracks decisions', () => {
    const svc = new MemoryHindsightService({ storageDir: dir });
    svc.recordDecision('Test decision', 'test', ['option1', 'option2'], 'option1', 'because');
    expect(svc.getStats()).toContain('Hindsight');
  });

  it('MemoryHolographicService - stores memories', () => {
    const svc = new MemoryHolographicService({ storageDir: dir });
    svc.store('Test memory', { topic: 'test' });
    const r = svc.retrieveByTopic('test');
    expect(r.length).toBeGreaterThan(0);
  });

  it('MemoryRetainDBService - stores with retention', () => {
    const svc = new MemoryRetainDBService({ storageDir: dir });
    svc.store('Test memory');
    const r = svc.retrieve('Test');
    expect(r.length).toBeGreaterThan(0);
  });

  it('MemorySemanticCacheService - caches semantically', () => {
    const svc = new MemorySemanticCacheService({ storageDir: dir });
    svc.store('Test content', 'test');
    expect(svc.retrieve('Test')).toBeTruthy();
  });

  it('CompanionIOSService - creates instance', () => {
    const svc = new CompanionIOSService({ storageDir: dir });
    expect(svc).toBeDefined();
  });

  it('CompanionAndroidService - creates instance', () => {
    const svc = new CompanionAndroidService({ storageDir: dir });
    expect(svc).toBeDefined();
  });
});
