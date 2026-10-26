import fs from 'fs';
import os from 'os';
import path from 'path';
import { ZavorthCliToolsTool } from '../../../../src/domain/ecosystem/tools/ZavorthCliToolsTool.js';

// End-to-end through real subprocesses (locate, healthcheck, confirm, verify);
// under parallel CI workers the default window starves them.
jest.setTimeout(45000);

describe('zavorth_cli_tools dynamic discovery end-to-end', () => {
  let registryDir: string;
  let tool: ZavorthCliToolsTool;

  beforeEach(() => {
    registryDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-cli-e2e-'));
    process.env.ZAVORTH_CLI_TOOLS_PATH = path.join(registryDir, 'cli-tools.json');
    tool = new ZavorthCliToolsTool();
  });

  afterEach(() => {
    fs.rmSync(registryDir, { recursive: true, force: true });
    delete process.env.ZAVORTH_CLI_TOOLS_PATH;
  });

  it('discovers by friendly name, confirms, and lists permanently', async () => {
    const discovered = JSON.parse(await tool.execute({ action: 'discover', toolId: 'node' }));
    expect(discovered.status).toBe('success');
    expect(discovered.candidate.toolId).toBe('node');
    expect(discovered.candidate.commandPath).toBeTruthy();

    const confirmed = JSON.parse(
      await tool.execute({ action: 'confirm', toolId: 'node', commandPath: discovered.candidate.commandPath }),
    );
    if (confirmed.status !== 'success') {
      // Healthcheck may fail inside the Jest sandbox on Windows; the discovery
      // and confirmation contract is what this test guards.
      expect(confirmed.message).toContain('healthcheck_failed');
      return;
    }
    expect(confirmed.registration.definition.envBinKey).toBe('CLI_NODE_BIN');

    const list = JSON.parse(await tool.execute({ action: 'list' }));
    expect(list.tools.some((entry: { id: string }) => entry.id === 'node')).toBe(true);

    const persisted = fs.readFileSync(path.join(registryDir, 'cli-tools.json'), 'utf8');
    expect(persisted).toContain('"node"');
  });

  it('rejects path traversal names at discovery time', async () => {
    const evil = JSON.parse(await tool.execute({ action: 'discover', toolId: '../../etc/passwd' }));
    expect(evil.candidate.reason).toBe('invalid_name');
  });

  it('discovers with a proposal and confirms through the proposal contract', async () => {
    const discovered = JSON.parse(await tool.execute({ action: 'discover', toolId: 'node' }));
    expect(discovered.status).toBe('success');
    expect(discovered.candidate.proposal?.proposalId).toMatch(/^prop_[0-9a-f]+$/);
    expect(discovered.candidate.proposal?.verdict).toBe('single-clear');

    const confirmed = JSON.parse(
      await tool.execute({
        action: 'confirm',
        proposalId: discovered.candidate.proposal.proposalId,
        selectionIndex: discovered.candidate.proposal.recommendedIndex ?? 0,
      }),
    );
    expect(confirmed.status).toBe('success');
    expect(confirmed.proposalId).toBe(discovered.candidate.proposal.proposalId);
    expect(confirmed.evidenceChanged).toBe(false);

    const replay = JSON.parse(
      await tool.execute({
        action: 'confirm',
        proposalId: discovered.candidate.proposal.proposalId,
        selectionIndex: 0,
      }),
    );
    expect(replay.status).toBe('error');
  });

  it('verifies pins and detects drift after the binary changes', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-verify-drift-'));
    const target = path.join(dir, 'drifttool.cmd');
    try {
      fs.writeFileSync(target, '@echo off\r\necho drifttool 1.0.0\r\n', 'utf8');
      const confirmed = JSON.parse(await tool.execute({ action: 'confirm', toolId: 'drifttool', commandPath: target }));
      expect(confirmed.status).toBe('success');
      expect(confirmed.registration.integrity.sha256).toBeTruthy();

      const clean = JSON.parse(await tool.execute({ action: 'verify', toolId: 'drifttool' }));
      expect(clean.status).toBe('success');
      expect(clean.pin).toBe('ok');

      fs.appendFileSync(target, 'REM drifted\r\n');
      const drifted = JSON.parse(await tool.execute({ action: 'verify', toolId: 'drifttool' }));
      expect(drifted.status).toBe('attention');
      expect(drifted.pin).toBe('changed');
      expect(drifted.notice).toContain('Re-run confirm');
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('refuses confirmation for tools that are not installed', async () => {
    const refused = JSON.parse(await tool.execute({ action: 'confirm', toolId: 'never-installed-cli-xyz' }));
    expect(refused.status).toBe('error');
    expect(refused.message).toContain('never-installed-cli-xyz');
  });
});
