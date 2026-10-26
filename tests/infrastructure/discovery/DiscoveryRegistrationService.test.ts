import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { DiscoveryRegistrationService } from '../../../src/infrastructure/discovery/DiscoveryRegistrationService.js';
import { ZavorthExternalAgentGatewayService } from '../../../src/domain/execution/application/ZavorthExternalAgentGatewayService.js';
import type { DiscoveredAgentCandidate } from '../../../src/domain/external-agents/discovery/DiscoveredAgentCandidate.js';
import type { DiscoveryTriageAssessment } from '../../../src/domain/external-agents/discovery/DiscoveryTriage.js';

function triaged(overrides: {
  manifest?: Record<string, unknown>;
  capabilities?: readonly string[];
  declaredCapabilities?: readonly string[];
  fingerprint?: string;
}): { candidate: DiscoveredAgentCandidate; assessment: DiscoveryTriageAssessment } {
  const fingerprint = overrides.fingerprint ?? 'a'.repeat(64);
  return {
    candidate: {
      fingerprint,
      sourceKind: 'workspace-manifest',
      evidence: ['package.json bin in .'],
      rawManifest: { id: 'demo-cli', label: 'Demo CLI', command: 'demo-cli', ...(overrides.manifest ?? {}) },
      ...(overrides.declaredCapabilities ? { declaredCapabilities: [...overrides.declaredCapabilities] } : {}),
    },
    assessment: {
      fingerprint,
      verdict: 'agent',
      preferredTransport: 'cli',
      capabilities: [...(overrides.capabilities ?? ['tool.search'])],
      operationalConstraints: [],
      rationale: 'declares an agent identity with tools',
    },
  };
}

describe('DiscoveryRegistrationService (discovery P1.b.3)', () => {
  let tempDir: string;
  let registryFile: string;
  let gateway: ZavorthExternalAgentGatewayService;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-discovery-registration-test-'));
    registryFile = path.join(tempDir, 'data', 'runtime', 'external-agent-profiles.json');
    fs.mkdirSync(path.dirname(registryFile), { recursive: true });
    gateway = new ZavorthExternalAgentGatewayService({ projectRoot: tempDir, registryFile });
  });

  afterEach(() => {
    gateway.close();
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  });

  it('registers triaged agents into the active gateway catalog (visible to /agentes)', () => {
    const service = new DiscoveryRegistrationService({ gateway });
    const result = service.registerApproved({ approved: [triaged({})] });

    expect(result.warnings).toEqual([]);
    expect(result.previews).toEqual([]);
    expect(result.registered).toHaveLength(1);
    expect(result.registered[0]?.id).toBe('discovery-demo-cli');

    // The same catalog surface consumed by the /agentes command and the
    // TransportSelectionPolicy (P1.a) now sees the agent.
    const snapshot = gateway.buildRegistrySnapshot();
    const profile = snapshot.profiles.find((entry) => entry.id === 'discovery-demo-cli');
    expect(profile).toBeDefined();
    expect(profile?.adapter).toBe('cli');
    expect(profile?.command).toBe('demo-cli');
    expect(profile?.status).toBe('enabled');
    expect(profile?.allowedCapabilities).toEqual(['tool.search']);

    // Registration never unlocks live execution — the house gates hold.
    expect(profile?.liveExecutionEnabled).toBe(false);
    expect(profile?.safety.requiresApprovalPerInvocation).toBe(true);
  });

  it('yields dry-run previews and leaves the catalog untouched without approval', () => {
    const service = new DiscoveryRegistrationService({ gateway });
    const result = service.registerApproved({ approved: [triaged({})], approvalGranted: false });

    expect(result.registered).toEqual([]);
    expect(result.previews).toHaveLength(1);
    expect(result.previews[0]?.id).toBe('discovery-demo-cli');
    expect(gateway.buildRegistrySnapshot().profiles).toEqual([]);
  });

  it('upserts one catalog entry when the same candidate registers twice', () => {
    const service = new DiscoveryRegistrationService({ gateway });
    service.registerApproved({ approved: [triaged({})] });
    service.registerApproved({ approved: [triaged({ capabilities: ['tool.invoke'] })] });

    const snapshot = gateway.buildRegistrySnapshot();
    const matches = snapshot.profiles.filter((entry) => entry.id === 'discovery-demo-cli');
    expect(matches).toHaveLength(1);
    expect(matches[0]?.allowedCapabilities).toEqual(['tool.invoke']);
  });

  it('falls back to the candidate declared capabilities when triage maps none', () => {
    const service = new DiscoveryRegistrationService({ gateway });
    service.registerApproved({
      approved: [triaged({ capabilities: [], declaredCapabilities: ['tool.invoke', 'tool.render'] })],
    });

    const profile = gateway.buildRegistrySnapshot().profiles.find((entry) => entry.id === 'discovery-demo-cli');
    expect(profile?.allowedCapabilities).toEqual(['tool.invoke', 'tool.render']);
  });

  it('degrades a failing registration into a warning and keeps registering the rest', () => {
    const throwingGateway = {
      registerProfile: (input: { id?: string | null }) => {
        if (input.id === 'discovery-alpha') {
          throw new Error('registry locked');
        }
        return { status: 'registered' };
      },
    } as unknown as Pick<ZavorthExternalAgentGatewayService, 'registerProfile'>;

    const service = new DiscoveryRegistrationService({ gateway: throwingGateway });
    const result = service.registerApproved({
      approved: [
        triaged({ manifest: { id: 'alpha', label: 'Alpha' }, fingerprint: 'c'.repeat(64) }),
        triaged({ manifest: { id: 'keeper', label: 'Keeper' }, fingerprint: 'd'.repeat(64) }),
      ],
    });

    expect(result.registered).toHaveLength(1);
    expect(result.registered[0]?.id).toBe('discovery-keeper');
    expect(result.warnings[0]).toContain('registration of discovery-alpha failed: registry locked');
  });
});
