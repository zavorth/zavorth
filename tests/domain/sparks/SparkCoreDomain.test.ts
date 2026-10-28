import { describe, expect, it, beforeEach, afterEach } from '@jest/globals';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';
import { SparkRegistryService } from '../../../src/domain/ecosystem/sparks/application/services/SparkRegistryService.js';
import { SparksSubsystem } from '../../../src/domain/governance/infrastructure/self-modification/subsystems/SparksSubsystem.js';
import { AgentSwarmMeshService } from '../../../src/domain/ecosystem/infrastructure/external-agents/AgentSwarmMeshService.js';

describe('Marco 2: SparkRegistryService Core Domain', () => {
  let tempDir: string;
  let service: SparkRegistryService;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sparks-core-test-'));
    service = new SparkRegistryService({ storageRoot: tempDir });
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('initializes with smart default sparks and persists files', () => {
    const sparks = service.listSparks();
    expect(sparks.length).toBeGreaterThanOrEqual(2);

    const architect = service.getSpark('architect');
    expect(architect).toBeDefined();
    expect(architect?.role).toContain('System Architecture');

    // Verify physical persistence
    const architectDir = path.join(tempDir, 'architect');
    expect(fs.existsSync(path.join(architectDir, 'spark.json'))).toBe(true);
    expect(fs.existsSync(path.join(architectDir, 'SOUL.md'))).toBe(true);
    expect(fs.existsSync(path.join(architectDir, 'routines.json'))).toBe(true);
  });

  it('creates, updates and deletes a new Spark cleanly', () => {
    const created = service.createSpark({
      name: 'Security Reviewer',
      role: 'Vulnerability Analysis',
      avatar: 'shield',
      systemPrompt: 'Audit all incoming dependencies.',
      modelPreference: 'claude-3-5-sonnet',
      allowedTools: ['read_file', 'ast_grep'],
      swarmEnabled: true,
    });

    expect(created.id).toBe('security-reviewer');
    expect(service.getSpark('security-reviewer')).toBeDefined();

    const updated = service.updateSpark('security-reviewer', {
      modelPreference: 'gemini-2.5-pro',
      pricePerTaskSatoshis: 250,
    });
    expect(updated.modelPreference).toBe('gemini-2.5-pro');
    expect(updated.pricePerTaskSatoshis).toBe(250);

    const deleted = service.deleteSpark('security-reviewer');
    expect(deleted).toBe(true);
    expect(service.getSpark('security-reviewer')).toBeNull();
    expect(fs.existsSync(path.join(tempDir, 'security-reviewer'))).toBe(false);
  });

  it('maps Sparks to Swarm AgentPeerDescriptor and syncs with AgentSwarmMeshService', () => {
    const coder = service.getSpark('coder');
    expect(coder).toBeDefined();
    if (!coder) return;

    const peer = service.toAgentPeerDescriptor(coder);
    expect(peer.agentId).toBe('coder');
    expect(peer.capabilities).toContain(coder.role);
    expect(peer.status).toBe('available');

    // U2 TODO (sparks lane): AgentSwarmMeshService used to auto-sync peers
    // from a `sparkRegistry` constructor option (plus a syncSparks() method);
    // that wiring was removed by the i2 seam consolidation (commit b2bcaaed6).
    // Peers are registered explicitly now — restore constructor-level sync
    // when U2 re-wires the spark/swarm seam.
    const swarmMesh = new AgentSwarmMeshService();
    for (const swarmPeer of service.toSwarmPeers()) {
      swarmMesh.registerPeer(swarmPeer);
    }
    const peers = swarmMesh.listPeers();
    expect(peers.length).toBeGreaterThanOrEqual(2);
    expect(swarmMesh.getPeer('coder')?.agentId).toBe('coder');
  });
});

describe('Marco 2: SparksSubsystem Governance Integration', () => {
  let tempDir: string;
  let subsystem: SparksSubsystem;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sparks-subsystem-test-'));
    subsystem = new SparksSubsystem({ storageRoot: tempDir });
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('implements SelfConfigSubsystemContract with schema validation and snapshots', () => {
    expect(subsystem.id).toBe('sparks');
    expect(subsystem.sensitivity).toBe('normal');

    const desc = subsystem.describe();
    expect(desc.summary).toContain('autonomous Zavorth Sparks');
    expect(desc.state.totalSparks).toBeGreaterThanOrEqual(2);

    // Validate invalid change
    const invalidVal = subsystem.validate({ action: 'create', name: '' });
    expect(invalidVal.ok).toBe(false);

    // Apply create action via subsystem
    const applyResult = subsystem.apply({
      action: 'create',
      name: 'Docs Writer',
      role: 'Technical Documentation',
      systemPrompt: 'Write comprehensive documentation.',
    });
    expect(applyResult.success).toBe(true);

    const docsSpark = subsystem.getRegistry().getSpark('docs-writer');
    expect(docsSpark).toBeDefined();

    // Toggle swarm participation
    const toggleResult = subsystem.apply({
      action: 'toggle_swarm',
      id: 'docs-writer',
    });
    expect(toggleResult.success).toBe(true);
    expect(subsystem.getRegistry().getSpark('docs-writer')?.swarmEnabled).toBe(false);
  });
});
