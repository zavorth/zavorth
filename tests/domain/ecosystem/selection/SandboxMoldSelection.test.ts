import {
  BUILTIN_SANDBOX_MOLDS,
  findSandboxMold,
  SANDBOX_MOLD_CATEGORY,
  type SandboxMold,
} from '../../../../src/domain/ecosystem/selection/SandboxMoldCatalog.js';
import { isDeclarativeCapabilityMetadata } from '../../../../src/domain/ecosystem/selection/DeclarativeCapabilityMetadata.js';
import {
  SandboxMoldSelectionService,
  type SandboxMoldAvailability,
} from '../../../../src/domain/ecosystem/selection/SandboxMoldSelectionService.js';
import { SandboxSelectTool } from '../../../../src/domain/ecosystem/tools/SandboxSelectTool.js';
import { consumeOperation, createGrant, type GovernedGrant } from '../../../../src/domain/governance/grants/GrantKernel.js';

/**
 * P8/S8 — LLM-decide-o-sandbox: the declarative mold catalog, the
 * SelectionPlane/GrantKernel gates, the preparer and the agent-facing tool.
 * Subagents ride the same path (run_sandbox_code honors the mold parameter
 * through the SAME service singleton).
 */

const availabilityAll = (available: boolean, governedFix?: string) => (mold: SandboxMold): SandboxMoldAvailability => ({
  moldId: mold.metadata.capabilityId,
  available,
  detail: available ? 'probe ok' : 'probe failed',
  ...(governedFix ? { governedFix } : {}),
});

function makeGrant(options: { maxOperations?: number } = {}): GovernedGrant {
  return createGrant({
    domain: 'tools',
    principal: 'test-session',
    capability: 'sandbox-execution',
    budget: { limitAmount: Number.POSITIVE_INFINITY, currency: 'USD', maxOperations: options.maxOperations ?? 1 },
    ttlMs: 60_000,
    grantedBy: 'test',
  });
}

describe('SandboxMoldCatalog (P8/S8 — catálogo de moldes declarado)', () => {
  it('declares every mold under the STRICT SelectionPlane schema (honest metadata, fail-closed parse)', () => {
    expect(BUILTIN_SANDBOX_MOLDS.length).toBeGreaterThanOrEqual(5);
    for (const mold of BUILTIN_SANDBOX_MOLDS) {
      expect(isDeclarativeCapabilityMetadata(mold.metadata)).toBe(true);
      expect(mold.metadata.category).toBe(SANDBOX_MOLD_CATEGORY);
      expect(mold.hints.languages.length).toBeGreaterThan(0);
      expect(mold.hints.llmHint.length).toBeGreaterThan(20);
    }
  });

  it('covers every isolation tier with honest capabilities (no mold overpromises)', () => {
    const byId = new Map(BUILTIN_SANDBOX_MOLDS.map((mold) => [mold.metadata.capabilityId, mold]));
    expect(byId.get('sandbox.wasm')?.hints.languages).toEqual(['wasm']);
    expect(byId.get('sandbox.local-jail')?.hints.network).toBe('none');
    expect(byId.get('sandbox.docker')?.hints.needsContainerHost).toBe(true);
    expect(byId.get('sandbox.docker')?.hints.grantRequired).toBe(true);
    expect(byId.get('sandbox.firecracker')?.metadata.requiredTrustLevel).toBe('system_admin');
    // The cheapest tier is free; the strongest is the most expensive — honest fee hints.
    const wasm = byId.get('sandbox.wasm')!.metadata.feeHint ?? 0;
    const microvm = byId.get('sandbox.firecracker')!.metadata.feeHint ?? 0;
    expect(microvm).toBeGreaterThan(wasm);
  });

  it('finds molds case-normalized and fails closed on unknown ids', () => {
    expect(findSandboxMold('SANDBOX.DOCKER')?.metadata.capabilityId).toBe('sandbox.docker');
    expect(findSandboxMold('sandbox.ghost')).toBeNull();
    expect(findSandboxMold('')).toBeNull();
  });
});

describe('SandboxMoldSelectionService (P8/S8 — portões SelectionPlane/GrantKernel + preparador)', () => {
  const now = () => new Date('2026-10-22T15:00:00.000Z');
  const service = new SandboxMoldSelectionService({ ports: { isAvailable: availabilityAll(true), now } });

  it('listMolds carries the honest hints + live availability for the LLM to choose', () => {
    const listings = service.listMolds();
    expect(listings.map((entry) => entry.moldId)).toEqual(
      ['sandbox.wasm', 'sandbox.local-jail', 'sandbox.docker', 'sandbox.gvisor', 'sandbox.firecracker'],
    );
    const docker = listings.find((entry) => entry.moldId === 'sandbox.docker');
    expect(docker).toMatchObject({
      available: true,
      grantRequired: true,
      languages: ['javascript', 'python', 'shell'],
      llmHint: expect.stringContaining('sensitive'),
    });
  });

  it('select validates the LLM choice through the constraint gate with a precise elimination reason', () => {
    // read_only session choosing the system_admin firecracker tier: blocked.
    const restricted = new SandboxMoldSelectionService({
      ports: { isAvailable: availabilityAll(true), now },
    });
    expect(() => restricted.select({
      moldId: 'sandbox.firecracker',
      language: 'javascript',
      sessionTrustLevel: 'read_only',
    })).toThrow(/constraint gate/);

    // Wrong language for the mold: honest capability rejection.
    expect(() => service.select({
      moldId: 'sandbox.wasm',
      language: 'javascript',
      sessionTrustLevel: 'workspace_write',
    })).toThrow(/does not run javascript/);

    // Unknown mold: fail-closed with the catalog pointer.
    expect(() => service.select({
      moldId: 'sandbox.ghost',
      language: 'javascript',
      sessionTrustLevel: 'workspace_write',
    })).toThrow(/Unknown sandbox mold .* sandbox_select action=list/);
  });

  it('select gates grant-required molds through the GrantKernel (absent, active, exhausted)', () => {
    // Grant required and absent: fail-closed pointing at the approval path.
    expect(() => service.select({
      moldId: 'sandbox.docker',
      language: 'javascript',
      sessionTrustLevel: 'workspace_write',
      grant: null,
    })).toThrow(/requires an active governed grant/);

    // Active grant: the choice passes and consumes one operation (a 1-op grant
    // is exhausted BY this execution — the operation was covered).
    const prepared = service.select({
      moldId: 'sandbox.docker',
      language: 'python',
      sessionTrustLevel: 'workspace_write',
      grant: makeGrant({ maxOperations: 1 }),
    });
    expect(prepared).toMatchObject({
      moldId: 'sandbox.docker',
      ready: true,
      grantConsumed: true,
      securityLevel: 'container',
    });

    // An already-exhausted grant (its single operation was consumed) never
    // covers a new choice.
    const spent = consumeOperation(makeGrant({ maxOperations: 1 }));
    expect(() => service.select({
      moldId: 'sandbox.docker',
      language: 'python',
      sessionTrustLevel: 'workspace_write',
      grant: spent,
    })).toThrow(/requires an active governed grant/);
  });

  it('the preparer reports the not-ready mold with the S7 governed fix (never a bare failure)', () => {
    const gapped = new SandboxMoldSelectionService({
      ports: {
        isAvailable: availabilityAll(
          false,
          'propose sandbox provisioning through system_config (subsystem "sandbox", operation "provision")',
        ),
        now,
      },
    });
    const prepared = gapped.select({
      moldId: 'sandbox.docker',
      language: 'javascript',
      sessionTrustLevel: 'workspace_write',
      grant: makeGrant(),
    });
    expect(prepared.ready).toBe(false);
    expect(prepared.governedFix).toContain('system_config');
    expect(prepared.governedFix).toContain('"sandbox"');
  });

  it('grant-free molds never touch the GrantKernel gate (the cheap tiers stay cheap)', () => {
    const prepared = service.select({
      moldId: 'sandbox.local-jail',
      language: 'shell',
      sessionTrustLevel: 'workspace_write',
    });
    expect(prepared).toMatchObject({ moldId: 'sandbox.local-jail', ready: true, grantConsumed: false, securityLevel: 'local-jail' });
  });
});

describe('SandboxSelectTool (P8/S8 — the agent-facing surface)', () => {
  const now = () => new Date('2026-10-22T15:00:00.000Z');
  const service = new SandboxMoldSelectionService({ ports: { isAvailable: availabilityAll(true), now } });
  const tool = new SandboxSelectTool(service);

  it('action=list returns the full catalog with hints (what the LLM reads to choose)', async () => {
    const raw = await tool.execute({ action: 'list' });
    const parsed = JSON.parse(raw) as { molds: Array<{ moldId: string; llmHint: string }> };
    expect(parsed.molds).toHaveLength(5);
    expect(parsed.molds.every((entry) => entry.llmHint.length > 20)).toBe(true);
  });

  it('action=select validates and returns the prepared sandbox', async () => {
    const raw = await tool.execute({ action: 'select', mold: 'sandbox.local-jail', language: 'shell' });
    const parsed = JSON.parse(raw) as { selected: boolean; prepared: { moldId: string; ready: boolean } };
    expect(parsed.selected).toBe(true);
    expect(parsed.prepared.moldId).toBe('sandbox.local-jail');
  });

  it('action=select surfaces the gate rejection without throwing (the LLM reads the reason)', async () => {
    const raw = await tool.execute({ action: 'select', mold: 'sandbox.docker', language: 'javascript' });
    const parsed = JSON.parse(raw) as { selected: boolean; blockedBy: string };
    expect(parsed.selected).toBe(false);
    expect(parsed.blockedBy).toMatch(/active governed grant/);
  });

  it('requires the choice fields with precise errors', async () => {
    const missing = JSON.parse(await tool.execute({ action: 'select', language: 'javascript' })) as { error: string };
    expect(missing.error).toMatch(/requires the chosen "mold"/);
    const badAction = JSON.parse(await tool.execute({ action: 'teleport' })) as { error: string };
    expect(badAction.error).toMatch(/Use "list" or "select"/);
  });
});
