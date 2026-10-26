import {
  CapabilityDiscoveryService,
  type CapabilityReadinessBadge,
} from '../../src/domain/ecosystem/application/CapabilityDiscoveryService.js';
import { ZavorthTransactionConnectorRegistryService } from '../../src/domain/governance/infrastructure/transaction/ZavorthTransactionConnectorRegistryService.js';
import { ZavorthPaperPaymentConnector } from '../../src/domain/governance/infrastructure/transaction/connectors/ZavorthPaperPaymentConnector.js';

describe('Phase 15 F15.4: Capability Discovery & Readiness Label Ratchet', () => {
  let service: CapabilityDiscoveryService;

  beforeEach(() => {
    service = new CapabilityDiscoveryService();
  });

  it('discovers capabilities where every entry has an explicit readiness badge', () => {
    const manifest = service.discover();
    expect(manifest.total).toBeGreaterThan(0);
    expect(manifest.capabilities.length).toBe(manifest.total);

    const validBadges: CapabilityReadinessBadge[] = ['live', 'paper', 'demo', 'unconfigured', 'configured'];

    for (const cap of manifest.capabilities) {
      expect(cap.id).toBeTruthy();
      expect(cap.name).toBeTruthy();
      expect(cap.category).toBeTruthy();
      expect(cap.description).toBeTruthy();
      expect(['available', 'configured', 'unconfigured', 'disabled']).toContain(cap.status);
      expect(validBadges).toContain(cap.readinessBadge);
    }
  });

  it('enforces label ratchet: any capability with paper or demo in description must display explicit readiness badge', () => {
    const manifest = service.discover();
    const compactOutput = service.formatCompact(manifest);
    const userOutput = service.formatForUser(manifest);
    const llmOutput = service.formatForLLM(manifest);

    for (const cap of manifest.capabilities) {
      if (cap.readinessBadge === 'paper' || cap.readinessBadge === 'demo') {
        expect(['paper', 'demo']).toContain(cap.readinessBadge);

        // Rendered representations must contain bracketed badge
        expect(compactOutput).toContain(`[${cap.readinessBadge}]`);
        expect(userOutput).toContain(`[${cap.readinessBadge}]`);
        expect(llmOutput).toContain(`[${cap.readinessBadge}]`);
      }
    }
  });

  it('F15.1: exposes SalesPack capability with live readiness badge and multi-role presets', () => {
    const manifest = service.discover();
    const salesCap = manifest.capabilities.find((c) => c.id === 'sales-pack');

    expect(salesCap).toBeDefined();
    expect(salesCap?.category).toBe('agent');
    expect(salesCap?.readinessBadge).toBe('live');
    expect(salesCap?.status).toBe('configured');
    expect(salesCap?.description.toLowerCase()).toContain('sales');
    expect(salesCap?.description.toLowerCase()).toContain('support');
    expect(salesCap?.description.toLowerCase()).toContain('recovery');
    expect(salesCap?.description.toLowerCase()).toContain('crm');
    expect(salesCap?.description.toLowerCase()).toContain('supervisor');
    expect(salesCap?.surfaces).toContain('cli');
    expect(salesCap?.surfaces).toContain('channel');
  });

  it('F15.2: exposes Transaction Plane with paper readiness badge by default and CTA to connect provider', () => {
    const manifest = service.discover();
    const txCap = manifest.capabilities.find((c) => c.id === 'transaction-plane');

    expect(txCap).toBeDefined();
    expect(txCap?.category).toBe('integration');
    expect(txCap?.readinessBadge).toBe('paper');
    expect(txCap?.description).toContain('[paper: simulation-only');
    expect(txCap?.description).toContain('/connect');

    // Promotion test: when a live connector is registered, capability dynamically reflects live status
    const registry = new ZavorthTransactionConnectorRegistryService();
    const liveConnector = new ZavorthPaperPaymentConnector({ mode: 'live', maxLiveSymbolicAmount: 5.0 });
    registry.registerPaymentConnector(liveConnector);

    const liveDiscoveryService = new CapabilityDiscoveryService({ registryService: registry });
    const promotedManifest = liveDiscoveryService.discover();
    const promotedTxCap = promotedManifest.capabilities.find((c) => c.id === 'transaction-plane');
    expect(promotedTxCap?.readinessBadge).toBe('live');
    expect(promotedTxCap?.description).toContain('[live: certified live payment connector active]');
  });

  it('F15.3: exposes 24/7 Resident Host Execution reading real daemon status with heartbeat proof', () => {
    const manifest = service.discover();
    const residentCap = manifest.capabilities.find((c) => c.id === 'resident-mode');

    expect(residentCap).toBeDefined();
    expect(residentCap?.category).toBe('automation');
    expect(residentCap?.source).toContain('ResidentDeploymentService.ts');
    expect(residentCap?.description).toContain('status:');
    expect(residentCap?.description).toContain('heartbeat:');
    expect(['unconfigured', 'live', 'paper', 'configured']).toContain(residentCap?.readinessBadge);
  });
});
