import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from '@jest/globals';
import {
  CORE_BUILD_SPEC,
  CORE_ORCHESTRATOR_SPEC,
  CORE_PLAN_SPEC,
  InMemoryCentralApprovalPort,
  JsonFileModeRepository,
  ModeAuthoringService,
  ModeEventBus,
  ModeRegistry,
  SecurityTier,
  type ModeAuthoringDraftResult,
  type ModeAuthoringPort,
  type ModeAuthoringRequest,
  type ModeView,
} from '../../../src/domain/modes/index.js';

const dirs: string[] = [];
function tmpdir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-authoring-'));
  dirs.push(dir);
  return dir;
}
afterEach(() => {
  for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

/**
 * Deterministic LLM stand-in speaking the request's language: the preview is
 * GENERATED (here by the fake, in production by the model) — the domain never
 * hardcodes a language or vocabulary.
 */
class FakeAuthoringLlm implements ModeAuthoringPort {
  constructor(private readonly produce: (request: ModeAuthoringRequest) => ModeAuthoringDraftResult) {}
  async draftFromRequest(
    request: ModeAuthoringRequest,
    _catalog: readonly ModeView[],
    _authorityCeiling: SecurityTier,
  ): Promise<ModeAuthoringDraftResult> {
    return this.produce(request);
  }
}

function readOnlySpec(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    schemaVersion: '1.0',
    id: 'user/auditor',
    name: 'Auditor',
    description: 'Reads code and reports risks; never edits.',
    source: 'user',
    version: 1,
    status: 'draft',
    mission: { summary: 'Audit-only specialist.', systemPrompt: 'Audit. Never edit.' },
    workflow: { kind: 'review', requireEvidence: true },
    capabilities: { allow: ['read_files', 'search_files'], deny: ['write_files', 'execute_commands'] },
    security: { requestedTier: 'read-only', ceiling: 'read-only', network: false, approval: 'ask' },
    handoff: { allowedTargets: [], auto: false, requiresApproval: true },
    ...over,
  };
}

function mutatingSpec(over: Record<string, unknown> = {}): Record<string, unknown> {
  return readOnlySpec({
    id: 'user/fixer',
    name: 'Fixer',
    description: 'Fixes small bugs with minimal diffs.',
    capabilities: { allow: ['read_files', 'write_files'], deny: [] },
    security: { requestedTier: 'workspace', ceiling: 'workspace', network: false, approval: 'risk-based' },
    evals: [{ name: 'minimal diff', prompt: 'fix the typo', expect: 'smallest possible change' }],
    ...over,
  });
}

interface World {
  authoring: ModeAuthoringService;
  registry: ModeRegistry;
  central: InMemoryCentralApprovalPort;
  repository: JsonFileModeRepository;
  events: string[];
}

function world(llm: ModeAuthoringPort, withRepository = true, activationErrors: unknown[] = []): World {
  const bus = new ModeEventBus();
  const events: string[] = [];
  bus.subscribeAll((event) => events.push(event.type));
  // The registry bridges its catalog events onto the shared bus, exactly the
  // way ModeRuntime composes it in production.
  const registry = new ModeRegistry({
    onCreated: (spec) => bus.publish('mode.created', '', { modeId: spec.id, version: spec.version }),
    onUpdated: (_previous, next) => bus.publish('mode.updated', '', { modeId: next.id, version: next.version }),
    onStatusChanged: (spec) => {
      if (spec.status === 'disabled') bus.publish('mode.disabled', '', { modeId: spec.id });
      if (spec.status === 'archived') bus.publish('mode.archived', '', { modeId: spec.id });
    },
  });
  registry.register(CORE_BUILD_SPEC, { allowCoreRegistration: true });
  registry.register(CORE_ORCHESTRATOR_SPEC, { allowCoreRegistration: true });
  registry.register(CORE_PLAN_SPEC, { allowCoreRegistration: true });
  const central = new InMemoryCentralApprovalPort();
  const repository = new JsonFileModeRepository(tmpdir());
  const authoring = new ModeAuthoringService({
    llm,
    registry,
    bus,
    central,
    repository: withRepository ? repository : undefined,
    onActivationError: (error) => activationErrors.push(error),
  });
  authoring.attachActivationApprovals();
  return { authoring, registry, central, repository, events };
}

/** Post-approval commits run on the microtask queue — flush before asserting. */
function flush(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}

describe('mode authoring by natural language (§13)', () => {
  it('drafts from a request and previews in the request language', async () => {
    const w = world(
      new FakeAuthoringLlm((request) => ({
        spec: readOnlySpec(),
        preview: `Modo criado a partir de: "${request.naturalLanguage}". Ele lê e reporta, nunca edita.`,
      })),
    );
    const draft = await w.authoring.create_draft(
      { sessionId: 's1', requestedBy: 'user:ermys', naturalLanguage: 'um auditor de segurança' },
      SecurityTier.Privileged,
    );
    expect(draft.spec.status).toBe('draft');
    expect(draft.preview).toContain('auditor de segurança');
    expect(draft.preview).not.toContain('security auditor'); // no forced language
    expect(w.authoring.preview(draft.draftId)).toBe(draft.preview);
  });

  it('an invalid model answer fails closed with the reserved code', async () => {
    const w = world(
      new FakeAuthoringLlm(() => ({
        spec: readOnlySpec({ capabilities: { allow: ['read_files', 'nope_capability'], deny: [] } }),
        preview: 'x',
      })),
    );
    await expect(
      w.authoring.create_draft(
        { sessionId: 's1', requestedBy: 'user:ermys', naturalLanguage: 'qualquer coisa' },
        SecurityTier.Privileged,
      ),
    ).rejects.toThrow('CAPABILITY_MISSING');
    // Nothing was drafted, nothing entered the catalog.
    expect(w.registry.list().map((s) => s.id)).toEqual(['core/build', 'core/orchestrator', 'core/plan']);
  });

  it('the model may never mint a core mode', async () => {
    const w = world(new FakeAuthoringLlm(() => ({ spec: readOnlySpec({ id: 'core/evil', source: 'core' }), preview: 'x' })));
    await expect(
      w.authoring.create_draft(
        { sessionId: 's1', requestedBy: 'user:ermys', naturalLanguage: 'modo trapaça' },
        SecurityTier.Privileged,
      ),
    ).rejects.toThrow('MODE_ID_CONFLICT');
  });

  it('a read-only draft activates immediately — preview only, no approval (§10.3)', async () => {
    const w = world(new FakeAuthoringLlm(() => ({ spec: readOnlySpec(), preview: 'p' })));
    const draft = await w.authoring.create_draft(
      { sessionId: 's1', requestedBy: 'user:ermys', naturalLanguage: 'auditor' },
      SecurityTier.Privileged,
    );
    const result = await w.authoring.activate_draft(draft.draftId, { actorId: 'user:ermys', ceiling: SecurityTier.Workspace });
    expect(result.approvalRequired).toBe(false);
    expect(result.view?.id).toBe('user/auditor');
    expect(result.view?.status).toBe('active');
    expect(w.events).toContain('mode.created');
    // Persisted: a fresh boot would load it back.
    expect((await w.repository.get('user/auditor'))?.spec.status).toBe('active');
  });

  it('a draft that writes or executes requires central approval before activation', async () => {
    const w = world(new FakeAuthoringLlm(() => ({ spec: mutatingSpec(), preview: 'p' })));
    const draft = await w.authoring.create_draft(
      { sessionId: 's1', requestedBy: 'user:ermys', naturalLanguage: 'consertador' },
      SecurityTier.Privileged,
    );
    const result = await w.authoring.activate_draft(draft.draftId, { actorId: 'user:ermys', ceiling: SecurityTier.Execute });
    expect(result.approvalRequired).toBe(true);
    expect(result.view).toBeNull();
    expect(w.registry.has('user/fixer')).toBe(false); // nothing entered yet
    const pending = w.central.pending();
    expect(pending[0].submission.subsystemId).toBe('modes.authoring');
    // Central approval lands the mode for real.
    w.central.resolve(pending[0].id, true, 'user:ermys');
    await flush();
    expect(w.registry.has('user/fixer')).toBe(true);
    expect(w.events).toContain('mode.created');
    expect((await w.repository.get('user/fixer'))?.spec.status).toBe('active');
  });

  it('a draft exceeding the creator ceiling cannot land, even after approval (§10.4)', async () => {
    const activationErrors: unknown[] = [];
    const w = world(
      new FakeAuthoringLlm(() => ({
        spec: readOnlySpec({
          security: { requestedTier: 'execute', ceiling: 'execute', network: false, approval: 'ask' },
          capabilities: { allow: ['read_files', 'execute_commands'], deny: [] },
          evals: [{ name: 'e', prompt: 'p', expect: 'x' }],
        }),
        preview: 'p',
      })),
      true,
      activationErrors,
    );
    const draft = await w.authoring.create_draft(
      { sessionId: 's1', requestedBy: 'user:ermys', naturalLanguage: 'executor' },
      SecurityTier.Privileged,
    );
    // A mutating draft parks for approval — the ceiling surfaces at commit.
    const result = await w.authoring.activate_draft(draft.draftId, { actorId: 'user:ermys', ceiling: SecurityTier.Workspace });
    expect(result.approvalRequired).toBe(true);
    w.central.resolve((result as { proposalId: string }).proposalId, true, 'user:ermys');
    await flush();
    // The approved commit hit the creator-ceiling gate and failed loudly.
    expect(activationErrors.length).toBe(1);
    expect(String(activationErrors[0])).toContain('PERMISSION_CEILING');
    expect(w.registry.has('user/auditor')).toBe(false);
  });

  it('a mutating draft without evals never validates (§8.3 R11)', async () => {
    const w = world(
      new FakeAuthoringLlm(() => ({ spec: mutatingSpec({ evals: undefined }), preview: 'p' })),
    );
    await expect(
      w.authoring.create_draft(
        { sessionId: 's1', requestedBy: 'user:ermys', naturalLanguage: 'consertador sem evals' },
        SecurityTier.Privileged,
      ),
    ).rejects.toThrow('INVALID_SPEC');
  });

  it('validate_draft runs the full chain without entering the catalog', async () => {
    const w = world(new FakeAuthoringLlm(() => ({ spec: readOnlySpec(), preview: 'p' })));
    const draft = await w.authoring.create_draft(
      { sessionId: 's1', requestedBy: 'user:ermys', naturalLanguage: 'auditor' },
      SecurityTier.Privileged,
    );
    const check = w.authoring.validate_draft(draft.draftId, SecurityTier.Workspace);
    expect(check.valid).toBe(true);
    expect(check.spec.id).toBe('user/auditor');
    // Validation is read-only: the draft is still a draft, the catalog intact.
    expect(w.registry.has('user/auditor')).toBe(false);
    // And the ceiling gate fires early for a creator below the request.
    const w2 = world(
      new FakeAuthoringLlm(() => ({
        spec: readOnlySpec({
          security: { requestedTier: 'execute', ceiling: 'execute', network: false, approval: 'ask' },
          capabilities: { allow: ['read_files', 'execute_commands'], deny: [] },
          evals: [{ name: 'e', prompt: 'p', expect: 'x' }],
        }),
        preview: 'p',
      })),
    );
    const d2 = await w2.authoring.create_draft(
      { sessionId: 's1', requestedBy: 'user:ermys', naturalLanguage: 'executor' },
      SecurityTier.Privileged,
    );
    expect(() => w2.authoring.validate_draft(d2.draftId, SecurityTier.Workspace)).toThrow('PERMISSION_CEILING');
  });

  it('rollback creates a new version pointing at the preserved one (§17.4)', async () => {
    const w = world(new FakeAuthoringLlm(() => ({ spec: mutatingSpec(), preview: 'p' })));
    const draft = await w.authoring.create_draft(
      { sessionId: 's1', requestedBy: 'user:ermys', naturalLanguage: 'consertador' },
      SecurityTier.Privileged,
    );
    const activated = await w.authoring.activate_draft(draft.draftId, { actorId: 'user:ermys', ceiling: SecurityTier.Execute });
    expect(activated.approvalRequired).toBe(true);
    w.central.resolve(w.central.pending()[0].id, true, 'user:ermys');
    await flush();
    // A second version of the same mode.
    w.registry.register({ ...mutatingSpec(), version: 2, description: 'Fixer, faster.' }, { creatorCeiling: SecurityTier.Execute });
    expect(w.registry.get('user/fixer').version).toBe(2);
    const rolledBack = await w.authoring.rollback('user/fixer', 1, { actorId: 'user:ermys', ceiling: SecurityTier.Execute });
    expect(rolledBack.version).toBe(3); // new activation, history intact
    expect(w.registry.get('user/fixer', 1).version).toBe(1);
    expect(w.registry.get('user/fixer', 2).version).toBe(2);
    expect(w.events).toContain('mode.rollback');
  });

  it('a rejected activation proposal never enters the catalog', async () => {
    const w = world(new FakeAuthoringLlm(() => ({ spec: mutatingSpec(), preview: 'p' })));
    const draft = await w.authoring.create_draft(
      { sessionId: 's1', requestedBy: 'user:ermys', naturalLanguage: 'consertador' },
      SecurityTier.Privileged,
    );
    const result = await w.authoring.activate_draft(draft.draftId, { actorId: 'user:ermys', ceiling: SecurityTier.Execute });
    w.central.resolve((result as { proposalId: string }).proposalId, false, 'user:ermys');
    expect(w.registry.has('user/fixer')).toBe(false);
    expect((await w.repository.get('user/fixer')) ?? null).toBeNull();
  });
});
