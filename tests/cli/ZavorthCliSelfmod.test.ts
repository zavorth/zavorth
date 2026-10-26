import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  handleZavorthCliRegistrySelfmodCommand,
  parseSelfmodArgs,
  composeSelfmodCentralApprovalPort,
  type ZavorthCliSelfmodOverrides,
} from '../../src/presentation/cli/ZavorthCliRegistrySelfmod.js';
import {
  SelfModificationCommandService,
  type SelfmodCentralApprovalPort,
  type SelfmodCentralPermissionRequest,
} from '../../src/domain/governance/infrastructure/control-planes/SelfModificationCommandService.js';
import { SelfModificationPathPolicyService } from '../../src/domain/governance/infrastructure/self-modification/SelfModificationPathPolicyService.js';
import { SafeModificationService } from '../../src/application/services/SafeModificationService.js';
import { PermissionService } from '../../src/domain/security/application/services/PermissionService.js';
import type { ZavorthCliRuntime, ZavorthCliFlags, CliWriter } from '../../src/presentation/cli/ZavorthCliContract.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;

const originalSkillContent = '---\nname: pack-a\n---\n# Pack A\n';
const appliedSkillContent = '---\nname: pack-a\n---\n# Pack A\n\nApplied body.\n';

describe('parseSelfmodArgs (zavorth selfmod CLI)', () => {
  it('parses preview with --file and --instruction', () => {
    expect(parseSelfmodArgs('preview --file docs/note.md --instruction "fix heading"')).toEqual({
      action: 'preview',
      filePath: 'docs/note.md',
      instruction: 'fix heading',
    });
  });

  it('parses the legacy "<file> -- <instruction>" form', () => {
    expect(parseSelfmodArgs('preview docs/note.md -- fix heading')).toEqual({
      action: 'preview',
      filePath: 'docs/note.md',
      instruction: 'fix heading',
    });
  });

  it('parses goal previews', () => {
    expect(parseSelfmodArgs('preview --goal "harden the gateway"')).toEqual({
      action: 'goal',
      goal: 'harden the gateway',
    });
  });

  it('parses apply and rollback with --yes', () => {
    expect(parseSelfmodArgs('apply abc-123 --yes')).toEqual({ action: 'apply', previewId: 'abc-123', yes: true });
    expect(parseSelfmodArgs('rollback chg-9')).toEqual({ action: 'rollback', changeId: 'chg-9', yes: false });
  });

  it('parses history with a default and explicit limit', () => {
    expect(parseSelfmodArgs('history')).toEqual({ action: 'history', last: 20 });
    expect(parseSelfmodArgs('history --last 5')).toEqual({ action: 'history', last: 5 });
  });

  it('rejects empty or malformed input', () => {
    expect(parseSelfmodArgs('')).toBeNull();
    expect(parseSelfmodArgs('preview')).toBeNull();
  });
});

describe('zavorth selfmod CLI under the central approval registry', () => {
  let root: string;
  let journalDir: string;
  let registry: ReturnType<typeof createCentralApprovalRegistry>;
  let service: SelfModificationCommandService;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-cli-selfmod-'));
    journalDir = path.join(root, 'data', 'runtime', 'selfmod-journal');
    fs.mkdirSync(path.join(root, 'config'), { recursive: true });
    fs.mkdirSync(path.join(root, 'skills', 'pack-a'), { recursive: true });
    fs.mkdirSync(path.join(root, 'tmp', 'selfmod-previews'), { recursive: true });
    fs.mkdirSync(path.join(root, 'tmp', 'selfmod-goal-previews'), { recursive: true });
    fs.mkdirSync(path.join(root, 'tmp', 'selfmod-shadow-workspaces'), { recursive: true });
    fs.mkdirSync(path.join(root, 'data', 'runtime', 'selfmod-history'), { recursive: true });
    fs.copyFileSync(
      path.join(__dirname, '..', 'services', 'config', 'selfmod-path-policy.json'),
      path.join(root, 'config', 'selfmod-path-policy.json'),
    );
    fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify({ name: 'tmp' }), 'utf8');
    fs.writeFileSync(path.join(root, 'skills', 'pack-a', 'SKILL.md'), originalSkillContent, 'utf8');
    registry = createCentralApprovalRegistry();
    service = composeFixtureService(root, journalDir, registry.port);
  });

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('composes the central approval registry over the real PermissionService with a bridged latest-decision lookup', async () => {
    const approvedRequestForTarget = asPartial<SelfmodCentralPermissionRequest>({
      permission_id: 'perm-live-1',
      status: 'approved',
      executor: 'selfmod',
      kind: 'apply',
      requested_value: 'pv-1',
      requested_by: 'cli-tester',
      reason: 'released on another surface',
    });
    const createRequest = jest.fn().mockResolvedValue(
      asPartial<SelfmodCentralPermissionRequest>({
        permission_id: 'perm-live-2',
        status: 'pending',
        executor: 'selfmod',
        kind: 'apply',
        requested_value: null,
        requested_by: 'cli-tester',
        reason: 'r',
      }),
    );
    const getRequest = jest.fn().mockResolvedValue(undefined);
    const approveRequest = jest.fn().mockResolvedValue(approvedRequestForTarget);
    const listRequests = jest.fn().mockResolvedValue([
      // Repository list is ordered by updated_at DESC: the first match is the
      // latest decision for the target, whatever its status.
      approvedRequestForTarget,
      asPartial<SelfmodCentralPermissionRequest>({
        permission_id: 'perm-live-0',
        status: 'pending',
        executor: 'selfmod',
        kind: 'apply',
        requested_value: 'pv-1',
        requested_by: 'someone',
        reason: 'older pending copy',
      }),
    ]);
    const spies = [
      jest.spyOn(PermissionService.prototype, 'createRequest').mockImplementation(createRequest),
      jest.spyOn(PermissionService.prototype, 'getRequest').mockImplementation(getRequest),
      jest.spyOn(PermissionService.prototype, 'approveRequest').mockImplementation(approveRequest),
      jest.spyOn(PermissionService.prototype, 'listRequests').mockImplementation(listRequests),
    ];

    try {
      const port = composeSelfmodCentralApprovalPort();

      await port.createRequest({ executor: 'selfmod', kind: 'apply', reason: 'r' });
      expect(createRequest).toHaveBeenCalledWith({ executor: 'selfmod', kind: 'apply', reason: 'r' });

      await port.getRequest('perm-live-1');
      expect(getRequest).toHaveBeenCalledWith('perm-live-1');

      await port.approveRequest('perm-live-1', 'cli-tester', { decision_note: 'local operator' });
      expect(approveRequest).toHaveBeenCalledWith('perm-live-1', 'cli-tester', { decision_note: 'local operator' });

      const latest = await port.findLatestRequest?.({
        executor: 'selfmod',
        kind: 'apply',
        requested_value: 'pv-1',
      });
      expect(listRequests).toHaveBeenCalledWith('all', 100);
      expect(latest).toBe(approvedRequestForTarget);
    } finally {
      for (const spy of spies) {
        spy.mockRestore();
      }
    }
  });

  it('preview creates a central pending request and surfaces approvalId in human and JSON output', async () => {
    const human = await runSelfmod(
      'preview --file skills/pack-a/SKILL.md --instruction "extend the skill body"',
      makeFlags(false),
      service,
    );
    expect(human.result.ok).toBe(true);
    expect(human.lines).toContain('approvalId: perm-1');
    expect(registry.port.createRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        executor: 'selfmod',
        kind: 'apply',
        requested_by: 'cli-tester',
      }),
    );
    expect(registry.requests.get('perm-1')?.status).toBe('pending');

    const json = await runSelfmod(
      'preview --file skills/pack-a/SKILL.md --instruction "extend the skill body again"',
      makeFlags(true),
      service,
    );
    expect(json.result.ok).toBe(true);
    const parsedJson = JSON.parse(json.lines) as Record<string, unknown>;
    expect(typeof parsedJson.approvalId).toBe('string');
    expect(parsedJson.approvalId).not.toBeNull();
  });

  it('apply without --yes never executes: it reports the /approve instruction, exits as failure, and leaves the disk untouched', async () => {
    const preview = await service.createPreview(
      'skills/pack-a/SKILL.md',
      'fixture instruction',
      'cli-tester',
      {},
      { surface: 'cli' },
    );
    expect(preview.success).toBe(true);
    const previewId = String(preview.previewId);
    const approvalId = String(preview.approvalId);

    const blocked = await runSelfmod(`apply ${previewId}`, makeFlags(false), service);

    expect(blocked.result.ok).toBe(false);
    expect(blocked.result.error).toContain('requires central approval');
    expect(blocked.lines).toContain(`approvalId: ${approvalId}`);
    expect(blocked.lines).toContain(`approve via /approve ${approvalId}`);
    expect(fs.readFileSync(path.join(root, 'skills', 'pack-a', 'SKILL.md'), 'utf8')).toBe(originalSkillContent);
    expect(registry.requests.get(approvalId)?.status).toBe('pending');
    expect(registry.port.approveRequest).not.toHaveBeenCalled();
  });

  it('apply without --yes behaves the same on an interactive TTY (no legacy stdin branch)', async () => {
    const preview = await service.createPreview(
      'skills/pack-a/SKILL.md',
      'fixture instruction',
      'cli-tester',
      {},
      { surface: 'cli' },
    );
    const previewId = String(preview.previewId);
    const approvalId = String(preview.approvalId);

    const originalIsTTY = process.stdin.isTTY;
    Object.defineProperty(process.stdin, 'isTTY', { value: true, configurable: true });
    try {
      const blocked = await runSelfmod(`apply ${previewId}`, makeFlags(false), service);
      expect(blocked.result.ok).toBe(false);
      expect(blocked.lines).toContain(`approve via /approve ${approvalId}`);
      expect(fs.readFileSync(path.join(root, 'skills', 'pack-a', 'SKILL.md'), 'utf8')).toBe(originalSkillContent);
    } finally {
      Object.defineProperty(process.stdin, 'isTTY', { value: originalIsTTY, configurable: true });
    }
  });

  it('apply --yes resolves the central request as the local operator and executes the mutation', async () => {
    const preview = await service.createPreview(
      'skills/pack-a/SKILL.md',
      'fixture instruction',
      'cli-tester',
      {},
      { surface: 'cli' },
    );
    const previewId = String(preview.previewId);
    const approvalId = String(preview.approvalId);

    const applied = await runSelfmod(`apply ${previewId} --yes`, makeFlags(false), service);

    expect(applied.result.ok).toBe(true);
    expect(registry.port.approveRequest).toHaveBeenCalledWith(approvalId, 'cli-tester');
    expect(registry.requests.get(approvalId)?.status).toBe('approved');
    expect(fs.readFileSync(path.join(root, 'skills', 'pack-a', 'SKILL.md'), 'utf8')).toBe(appliedSkillContent);
    expect(applied.lines).toContain('selfmod: ok');

    const changeId = extractChangeId(applied.lines);
    expect(changeId).toBeTruthy();

    // The journal records the released mutation with the central approval id.
    const applyEntry = readJournalEntries(journalDir).find((entry) => entry.operation === 'apply');
    expect(applyEntry).toEqual(
      expect.objectContaining({
        success: true,
        approvalId,
        requestedBy: 'cli-tester',
        surface: 'cli',
      }),
    );
  });

  it('rollback without --yes stays blocked; rollback --yes approves its own request and restores the file', async () => {
    const preview = await service.createPreview(
      'skills/pack-a/SKILL.md',
      'fixture instruction',
      'cli-tester',
      {},
      { surface: 'cli' },
    );
    const applied = await service.applyPreview(
      String(preview.previewId),
      'cli-tester',
      { surface: 'cli' },
      { approvedBy: 'cli-tester' },
    );
    expect(applied.success).toBe(true);
    const changeId = String(applied.changeId);
    const skillPath = path.join(root, 'skills', 'pack-a', 'SKILL.md');

    const blockedRollback = await runSelfmod(`rollback ${changeId}`, makeFlags(false), service);
    expect(blockedRollback.result.ok).toBe(false);
    expect(blockedRollback.lines).toMatch(/approve via \/approve perm-\d+/);
    expect(fs.readFileSync(skillPath, 'utf8')).toBe(appliedSkillContent);

    const rollbackApprovalId = findRollbackRequestId(registry);
    expect(rollbackApprovalId).toBeTruthy();

    const rolled = await runSelfmod(`rollback ${changeId} --yes`, makeFlags(false), service);
    expect(rolled.result.ok).toBe(true);
    expect(registry.port.approveRequest).toHaveBeenCalledWith(rollbackApprovalId, 'cli-tester');
    expect(registry.requests.get(String(rollbackApprovalId))?.status).toBe('approved');
    expect(fs.readFileSync(skillPath, 'utf8')).toBe(originalSkillContent);
  });

  function composeFixtureService(
    projectRoot: string,
    journalRoot: string,
    port: SelfmodCentralApprovalPort,
  ): SelfModificationCommandService {
    return new SelfModificationCommandService({
      projectRoot,
      previewDir: path.join(projectRoot, 'tmp', 'selfmod-previews'),
      goalPreviewDir: path.join(projectRoot, 'tmp', 'selfmod-goal-previews'),
      historyDir: path.join(projectRoot, 'data', 'runtime', 'selfmod-history'),
      shadowWorkspaceDir: path.join(projectRoot, 'tmp', 'selfmod-shadow-workspaces'),
      journalDir: journalRoot,
      pathPolicy: new SelfModificationPathPolicyService({ projectRoot }),
      safeModificationService: new SafeModificationService(projectRoot),
      permissionService: port,
      engine: asPartial({
        previewModification: async (input: { filePath: string }) => ({
          success: true,
          absolutePath: path.join(projectRoot, input.filePath),
          currentContent: originalSkillContent,
          proposedContent: appliedSkillContent,
          summary: 'Fixture preview proposal',
        }),
      }),
      selfmodPatternMemory: asPartial({
        rememberPreview: () => undefined,
        rememberApply: () => undefined,
        rememberRollback: () => undefined,
      }),
      selfmodImpactAnalyzer: asPartial({
        analyzeGoalPreview: () => null,
      }),
    });
  }
});

function createCentralApprovalRegistry() {
  const requests = new Map<string, SelfmodCentralPermissionRequest>();
  const port: SelfmodCentralApprovalPort = {
    createRequest: jest.fn(async (input) => {
      // Mirrors the real PermissionService: an existing pending match is
      // reused instead of duplicated (idempotent creation).
      const pending = [...requests.values()].find(
        (request) =>
          request.status === 'pending' &&
          request.executor === input.executor &&
          request.kind === input.kind &&
          (request.requested_value || null) === (input.requested_value || null),
      );
      if (pending) {
        return pending;
      }
      const request: SelfmodCentralPermissionRequest = {
        permission_id: `perm-${requests.size + 1}`,
        status: 'pending',
        executor: input.executor,
        kind: input.kind,
        requested_value: input.requested_value ?? null,
        requested_by: input.requested_by ?? null,
        reason: input.reason,
      };
      requests.set(request.permission_id, request);
      return request;
    }),
    getRequest: jest.fn(async (permissionId) => requests.get(permissionId)),
    findLatestRequest: jest.fn(async (input) => {
      const matches = [...requests.values()].filter(
        (request) =>
          request.executor === input.executor &&
          request.kind === input.kind &&
          (request.requested_value || null) === (input.requested_value || null),
      );
      return matches[matches.length - 1];
    }),
    approveRequest: jest.fn(async (permissionId, decidedBy) => {
      const request = requests.get(permissionId);
      if (!request) {
        throw new Error(`Permission request ${permissionId} not found.`);
      }
      expect(decidedBy).toBe('cli-tester');
      request.status = 'approved';
      return request;
    }),
  };
  return { port, requests };
}

function makeFlags(json: boolean): ZavorthCliFlags {
  return {
    command: null,
    repl: false,
    json,
    live: false,
    userId: 'cli-tester',
    platform: 'web',
    chatId: '',
    sessionId: '',
    workspaceHint: null,
    commandText: null,
    headless: false,
    approvalMode: null,
  };
}

async function runSelfmod(
  args: string,
  flags: ZavorthCliFlags,
  service: ZavorthCliSelfmodOverrides['service'],
): Promise<{ result: { ok: boolean; handled: boolean; output: string[]; error: string | null }; lines: string }> {
  const lines: string[] = [];
  const writer: CliWriter = {
    line: (text: string) => {
      lines.push(text);
    },
    error: (text: string) => {
      lines.push(text);
    },
  };
  const result = await handleZavorthCliRegistrySelfmodCommand({
    runtime: asPartial<ZavorthCliRuntime>({}),
    effectiveFlags: flags,
    commandName: 'selfmod',
    args,
    writer,
    selfmodOverrides: { service },
  });
  if (!result) {
    throw new Error('selfmod handler unexpectedly declined the command');
  }
  return { result, lines: lines.join('\n') };
}

function extractChangeId(output: string): string | null {
  const match = output.match(/changeId: (\S+)/);
  return match ? match[1] : null;
}

function findRollbackRequestId(
  registry: ReturnType<typeof createCentralApprovalRegistry>,
): string | null {
  const rollback = [...registry.requests.values()].find((request) => request.kind === 'rollback');
  return rollback ? rollback.permission_id : null;
}

function readJournalEntries(journalDir: string): Array<Record<string, unknown>> {
  const files = fs.existsSync(journalDir)
    ? fs.readdirSync(journalDir).filter((name) => name.endsWith('.jsonl'))
    : [];
  const entries: Array<Record<string, unknown>> = [];
  for (const file of files) {
    for (const line of fs.readFileSync(path.join(journalDir, file), 'utf8').split('\n')) {
      if (line.trim()) {
        entries.push(JSON.parse(line) as Record<string, unknown>);
      }
    }
  }
  return entries;
}
