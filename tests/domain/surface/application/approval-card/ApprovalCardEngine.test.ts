import {
  ApprovalCardEngine,
  InvalidApprovalQueueError,
  type ApprovalCardPresentation,
  type ApprovalCardSpec,
} from '../../../../../src/domain/surface/application/approval-card/index.js';
import {
  SURFACE_RESPONSE_CONTRACT_VERSION,
  type SurfaceResponseAction,
} from '../../../../../src/domain/surface/application/surface-response/SurfaceResponseContract.js';
import * as i18nServices from '../../../../../src/i18n/services.js';

const SUBJECT = 'selfmod/apply';
const PERMISSION_ID = '0123456789abcdef0123456789abcdef';
const SHORT_ID = '01234567';

function baseSpec(overrides?: Partial<ApprovalCardSpec>): ApprovalCardSpec {
  return {
    subject: SUBJECT,
    reason: 'Humanized feature reason',
    approval: { permissionId: PERMISSION_ID },
    channel: 'telegram',
    ...overrides,
  };
}

function renderedActions(card: ApprovalCardPresentation): SurfaceResponseAction[] {
  return card.surfaceResponse.actions ?? [];
}

describe('ApprovalCardEngine', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('renders native buttons with translated labels and ordinal-1 commands on telegram', async () => {
    const engine = new ApprovalCardEngine({
      translator: (key) => `T:${key}`,
    });
    const card = await engine.render(baseSpec());

    expect(card.usedNativeButtons).toBe(true);
    expect(renderedActions(card)).toHaveLength(2);
    const [approve, reject] = renderedActions(card);
    expect(approve.label).toBe('T:cards.actions.approve.once');
    expect(reject.label).toBe('T:cards.actions.reject');
    expect(approve.command).toBe('/approve 1');
    expect(reject.command).toBe('/reject 1');
    expect(card.surfaceResponse.blocks.map((block) => block.kind)).toEqual(['text', 'actions']);
  });

  it('renders a textual reply block with indented commands and the /perm listing on plain channel', async () => {
    const engine = new ApprovalCardEngine();
    const card = await engine.render(baseSpec({ channel: 'plain' }));

    expect(card.usedNativeButtons).toBe(false);
    expect(card.surfaceResponse.actions).toEqual([]);
    expect(card.text).toContain('This surface has no clickable buttons. Reply with:');
    expect(card.text).toContain('\n  /approve 1');
    expect(card.text).toContain('\n  /reject 1');
    expect(card.text).toContain('\n  /perm — list pending approvals');
    expect(card.surfaceResponse.blocks.map((block) => block.kind)).toEqual(['text']);

    const defaulted = await engine.render(baseSpec({ channel: null }));
    expect(defaulted.usedNativeButtons).toBe(false);
    expect(defaulted.text).toContain('Reply with:');
  });

  it('uses the resolved ordinal and lets an explicit spec ordinal win', async () => {
    const resolverCalls: string[] = [];
    const engine = new ApprovalCardEngine({
      ordinalResolver: async (permissionId) => {
        resolverCalls.push(permissionId);
        return 3;
      },
    });

    const resolved = await engine.render(baseSpec());
    expect(renderedActions(resolved).map((action) => action.command)).toEqual([
      '/approve 3',
      '/reject 3',
    ]);
    expect(resolved.text).toContain('Item #3 · selfmod/apply');
    expect(resolverCalls).toEqual([PERMISSION_ID]);

    const explicit = await engine.render(
      baseSpec({ approval: { permissionId: PERMISSION_ID, ordinal: 5 } }),
    );
    expect(renderedActions(explicit).map((action) => action.command)).toEqual([
      '/approve 5',
      '/reject 5',
    ]);
    expect(explicit.text).toContain('Item #5 · selfmod/apply');
    expect(resolverCalls).toEqual([PERMISSION_ID]);
  });

  it('never surfaces the permission id as an action path; the full id lives only in metadata', async () => {
    const engine = new ApprovalCardEngine();
    const card = await engine.render(baseSpec());

    expect(card.text).not.toContain(PERMISSION_ID);
    for (const action of renderedActions(card)) {
      expect(action.command || '').not.toContain(PERMISSION_ID);
      expect(action.callbackData || '').not.toContain(PERMISSION_ID);
    }
    expect(card.text).toContain(`Ref: ${SHORT_ID}`);
    expect(card.surfaceResponse.id).toBe(`approval-card:${SHORT_ID}`);
    expect(card.surfaceResponse.metadata?.permissionId).toBe(PERMISSION_ID);
  });

  it('falls back to the English belt while the cards.* catalog keys are missing', async () => {
    const engine = new ApprovalCardEngine();
    const card = await engine.render(baseSpec());

    expect(card.text).toContain('Approval needed: selfmod/apply');
    expect(card.text).toContain('Use the buttons below, or reply with /approve 1 · /reject 1.');
    expect(renderedActions(card).map((action) => action.label)).toEqual([
      '✓ Approve',
      '✗ Reject',
    ]);
  });

  it('prefers real catalog values over the belt when tService resolves the key', async () => {
    const tServiceSpy = jest
      .spyOn(i18nServices, 'tService')
      .mockImplementation((key: string, vars?: Record<string, string | number>) =>
        key === 'cards.title' ? `Catalog:${vars?.subject}` : `Catalog:${key}`,
      );

    const engine = new ApprovalCardEngine();
    const card = await engine.render(baseSpec());

    expect(tServiceSpy).toHaveBeenCalled();
    expect(card.surfaceResponse.title).toBe('Catalog:selfmod/apply');
    expect(renderedActions(card).map((action) => action.label)).toEqual([
      'Catalog:cards.actions.approve.once',
      'Catalog:cards.actions.reject',
    ]);
    expect(card.text).not.toContain('Approval needed:');
  });

  it('interpolates {subject} in the title and {approve}/{reject} in the button instruction', async () => {
    const engine = new ApprovalCardEngine();
    const card = await engine.render(baseSpec({ subject: 'workspace/write' }));

    expect(card.text).toContain('Approval needed: workspace/write');
    expect(card.text).toContain('Item #1 · workspace/write');
    expect(card.text).toContain('Use the buttons below, or reply with /approve 1 · /reject 1.');
  });

  it('renders one button per distinct action with scope-labelled commands and styles', async () => {
    const engine = new ApprovalCardEngine();
    const card = await engine.render(
      baseSpec({
        actions: [
          { action: 'approve', scope: 'session' },
          { action: 'approve', scope: 'workspace' },
          { action: 'reject' },
        ],
      }),
    );

    const actions = renderedActions(card);
    expect(actions.map((action) => action.label)).toEqual([
      '✓ Approve for this session',
      '✓ Approve for this workspace',
      '✗ Reject',
    ]);
    expect(actions.map((action) => action.command)).toEqual([
      '/approve 1 session',
      '/approve 1 workspace',
      '/reject 1',
    ]);
    expect(actions.map((action) => action.style)).toEqual(['success', 'success', 'danger']);
  });

  it('dedupes repeated action specs and keeps once-scoped commands bare', async () => {
    const engine = new ApprovalCardEngine();
    const card = await engine.render(
      baseSpec({
        actions: [
          { action: 'approve', scope: 'once' },
          { action: 'approve' },
          { action: 'reject' },
          { action: 'reject' },
        ],
      }),
    );

    expect(renderedActions(card).map((action) => action.command)).toEqual([
      '/approve 1',
      '/reject 1',
    ]);
  });

  it('lists scoped commands in the textual reply block when buttons are unavailable', async () => {
    const engine = new ApprovalCardEngine();
    const card = await engine.render(
      baseSpec({
        channel: 'plain',
        actions: [{ action: 'approve', scope: 'session' }, { action: 'reject' }],
      }),
    );

    expect(card.text).toContain('\n  /approve 1 session');
    expect(card.text).toContain('\n  /reject 1');
    expect(card.text).toContain('\n  /perm — list pending approvals');
  });

  it('renders the body in motor order: title, reason, item, lines, ref, instruction', async () => {
    const engine = new ApprovalCardEngine();
    const card = await engine.render(
      baseSpec({
        lines: [{ kind: 'raw', text: 'Workspace: default' }, { kind: 'raw', text: 'z'.repeat(400) }],
      }),
    );

    expect(card.text.split('\n')).toEqual([
      'Approval needed: selfmod/apply',
      '',
      'Humanized feature reason',
      'Item #1 · selfmod/apply',
      'Workspace: default',
      'z'.repeat(280),
      `Ref: ${SHORT_ID}`,
      '',
      'Use the buttons below, or reply with /approve 1 · /reject 1.',
    ]);
  });

  it('translates keyed lines with their vars and slices raw lines at 280', async () => {
    const engine = new ApprovalCardEngine({
      translator: (key, vars) =>
        key === 'feature.impact_line'
          ? `Impact: ${vars?.risk} risk, ${vars?.files} files`
          : `E:${key}`,
    });
    const card = await engine.render(
      baseSpec({
        lines: [
          { kind: 'key', key: 'feature.impact_line', vars: { risk: 'low', files: 2 } },
          { kind: 'raw', text: 'w'.repeat(300) },
        ],
      }),
    );

    expect(card.text).toContain('Impact: low risk, 2 files');
    expect(card.text).toContain('w'.repeat(280));
    expect(card.text).not.toContain('w'.repeat(281));
  });

  it('merges engine metadata with feature-provided raw metadata', async () => {
    const engine = new ApprovalCardEngine();
    const card = await engine.render(
      baseSpec({ metadata: { richPayload: { diffFiles: 2 }, sourceKind: 'selfmod' } }),
    );

    expect(card.surfaceResponse.metadata).toMatchObject({
      approvalCard: true,
      usedNativeButtons: true,
      permissionId: PERMISSION_ID,
      ordinal: 1,
      subject: SUBJECT,
      richPayload: { diffFiles: 2 },
      sourceKind: 'selfmod',
    });
  });

  it('emits the surface-response envelope with approval intent, warning tone and sliced summary', async () => {
    const engine = new ApprovalCardEngine();
    const card = await engine.render(baseSpec());
    const sr = card.surfaceResponse;

    expect(sr.version).toBe(SURFACE_RESPONSE_CONTRACT_VERSION);
    expect(sr.id).toBe(`approval-card:${SHORT_ID}`);
    expect(sr.intent).toBe('approval');
    expect(sr.tone).toBe('warning');
    expect(sr.title).toBe('Approval needed: selfmod/apply');
    expect(sr.summary).toBe(SUBJECT);

    const textBlock = sr.blocks.find((block) => block.kind === 'text');
    if (textBlock?.kind !== 'text') throw new Error('expected a text block');
    expect(textBlock.text).toBe(card.text);

    const long = await engine.render(baseSpec({ subject: 'x'.repeat(200) }));
    expect(long.surfaceResponse.summary).toBe('x'.repeat(120));
  });

  it('degrades NaN/zero/negative ordinals to 1', async () => {
    for (const bad of [Number.NaN, 0, -4]) {
      const engine = new ApprovalCardEngine({ ordinalResolver: () => bad });
      const card = await engine.render(baseSpec());
      expect(card.surfaceResponse.metadata?.ordinal).toBe(1);
      expect(renderedActions(card)[0].command).toBe('/approve 1');
    }
  });

  it('omits the reason line when the reason is empty', async () => {
    const engine = new ApprovalCardEngine();
    const card = await engine.render(baseSpec({ reason: '' }));
    const lines = card.text.split('\n');

    expect(lines[0]).toBe('Approval needed: selfmod/apply');
    expect(lines[1]).toBe('');
    expect(lines[2]).toBe('Item #1 · selfmod/apply');
    expect(card.text).not.toMatch(/\n\n\n/);
  });

  it('runs with all default dependencies against the real i18n service', async () => {
    const engine = new ApprovalCardEngine();
    const card = await engine.render(baseSpec());

    expect(card.usedNativeButtons).toBe(true);
    expect(card.surfaceResponse.title).toBe('Approval needed: selfmod/apply');
    expect(renderedActions(card).map((action) => action.label)).toEqual([
      '✓ Approve',
      '✗ Reject',
    ]);
    expect(card.surfaceResponse.metadata?.approvalCard).toBe(true);
  });

  it('truncates callback data to 64 bytes even when a formatter yields longer commands', async () => {
    const engine = new ApprovalCardEngine({
      commandFormatter: ({ action }) => `/${action} ${'x'.repeat(120)}`,
    });
    const card = await engine.render(baseSpec());

    for (const action of renderedActions(card)) {
      expect(action.command ? action.command.length : 0).toBeGreaterThan(64);
      expect(action.callbackData).toHaveLength(64);
      expect(action.callbackData).toBe(action.command ? action.command.slice(0, 64) : null);
    }
  });

  it('renders a queue as one response with per-item ordinal labels on telegram', async () => {
    const engine = new ApprovalCardEngine();
    const card = await engine.renderQueue([
      baseSpec({
        subject: 'selfmod/apply',
        approval: { permissionId: 'aaaaaaaa111111111111111111111111' },
      }),
      baseSpec({
        subject: 'plugin/install',
        approval: { permissionId: 'bbbbbbbb222222222222222222222222' },
      }),
    ]);

    expect(card.usedNativeButtons).toBe(true);
    const actions = renderedActions(card);
    expect(actions).toHaveLength(4);
    expect(actions.map((action) => action.label)).toEqual([
      '✓ Approve #1',
      '✗ Reject #1',
      '✓ Approve #2',
      '✗ Reject #2',
    ]);
    expect(actions.map((action) => action.command)).toEqual([
      '/approve 1',
      '/reject 1',
      '/approve 2',
      '/reject 2',
    ]);
    expect(card.text).toContain('Pending approvals (2)');
    expect(card.surfaceResponse.metadata).toEqual(
      expect.objectContaining({
        approvalQueue: true,
        queueSize: 2,
        queue: [
          expect.objectContaining({ ordinal: 1, permissionId: 'aaaaaaaa111111111111111111111111' }),
          expect.objectContaining({ ordinal: 2, permissionId: 'bbbbbbbb222222222222222222222222' }),
        ],
      }),
    );
  });

  it('renders a queue as a textual command list on a no-button channel', async () => {
    const engine = new ApprovalCardEngine();
    const card = await engine.renderQueue([
      baseSpec({ channel: 'cli', approval: { permissionId: 'aaaaaaaa111111111111111111111111' } }),
      baseSpec({ channel: 'cli', approval: { permissionId: 'bbbbbbbb222222222222222222222222' } }),
    ]);

    expect(card.usedNativeButtons).toBe(false);
    expect(renderedActions(card)).toHaveLength(0);
    expect(card.text).toContain('/approve 1');
    expect(card.text).toContain('/reject 2');
    expect(card.text).toContain('Pending approvals (2)');
  });

  it('keeps single-entry queue labels without the ordinal suffix', async () => {
    const engine = new ApprovalCardEngine();
    const card = await engine.renderQueue([baseSpec()]);

    expect(renderedActions(card).map((action) => action.label)).toEqual(['✓ Approve', '✗ Reject']);
  });

  it('rejects an empty queue with the domain error', async () => {
    const engine = new ApprovalCardEngine();

    await expect(engine.renderQueue([])).rejects.toThrow(InvalidApprovalQueueError);
    await expect(engine.renderQueue([])).rejects.toThrow(/empty/i);
  });

  it('rejects duplicate approvals in the queue', async () => {
    const engine = new ApprovalCardEngine();
    const spec = baseSpec();

    await expect(engine.renderQueue([spec, { ...spec }])).rejects.toThrow(/Duplicate/i);
  });

  it('rejects a queue rendered across mixed channels', async () => {
    const engine = new ApprovalCardEngine();

    await expect(
      engine.renderQueue([
        baseSpec({ channel: 'telegram', approval: { permissionId: 'aaaaaaaa111111111111111111111111' } }),
        baseSpec({ channel: 'cli', approval: { permissionId: 'bbbbbbbb222222222222222222222222' } }),
      ]),
    ).rejects.toThrow(/single channel/i);
  });

  it('rejects queue entries without a central permission id', async () => {
    const engine = new ApprovalCardEngine();

    await expect(engine.renderQueue([baseSpec({ approval: { permissionId: '' } })])).rejects.toThrow(
      /central permission id/i,
    );
  });
});
