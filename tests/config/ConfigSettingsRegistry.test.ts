import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  CONFIG_SETTINGS_REGISTRY,
  findConfigSetting,
  writeConfigSetting,
  configSettingsSchemaForLlm,
} from '../../src/shared/config/configSettings.js';
import { ConfigWatchService } from '../../src/shared/config/configWatch.js';
import { ConfigAuditLedger } from '../../src/shared/config/configAuditLedger.js';
import { configSettingsListHandler, configSettingsSetHandler } from '../../src/domain/execution/infrastructure/actions/ZavorthActionHandlersConfigSettings.js';
import { configIsolationStatusHandler } from '../../src/domain/execution/infrastructure/actions/ZavorthActionHandlersConfigIsolation.js';
import type { ZavorthActionHandlerInput } from '../../src/domain/execution/infrastructure/actions/ZavorthActionContracts.js';

function makeTempRoot(prefix: string): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function makeInput(root: string, operation: 'action.apply' | 'action.preview' | 'action.status', args: Record<string, unknown>): ZavorthActionHandlerInput {
  return {
    actionId: 'config.settings.set',
    operation,
    args,
    root,
    actorId: 'conversation-agent',
    sourceSurface: 'conversation',
  } as never;
}

describe('ConfigWatchService (external change detection)', () => {
  it('adopts baseline on first observation, then detects external drift', () => {
    const root = makeTempRoot('zavorth-watch-');
    try {
      fs.mkdirSync(path.join(root, '.zavorth'), { recursive: true });
      const watch = new ConfigWatchService({ projectRoot: root });
      const first = watch.detectExternalChange();
      expect(first.detected).toBe(false);
      expect(first.rule).toBe('config-watch/baseline-adopted');
      const unchanged = watch.detectExternalChange();
      expect(unchanged.detected).toBe(false);
      fs.writeFileSync(path.join(root, '.zavorth', 'cli-config.json'), JSON.stringify({ trust: { sandboxDefault: 'worktree' } }), 'utf8');
      const drifted = watch.detectExternalChange();
      expect(drifted.detected).toBe(true);
      expect(drifted.rule).toBe('config-watch/external-change');
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it('governed writes re-baseline so they are not flagged as external', async () => {
    const root = makeTempRoot('zavorth-watch-gov-');
    try {
      const watch = new ConfigWatchService({ projectRoot: root });
      watch.detectExternalChange();
      const outcome = writeConfigSetting({ root, settingId: 'trust.sandboxDefault', value: 'worktree', channel: 'conversation', origin: 'agent', actorId: 'a' });
      expect(outcome.ok).toBe(true);
      const after = watch.detectExternalChange();
      expect(after.detected).toBe(false);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});

describe('CONFIG_SETTINGS_REGISTRY (declarative)', () => {
  it('has the migrated settings with sensitivity assigned', () => {
    const ids = CONFIG_SETTINGS_REGISTRY.map((entry) => entry.id);
    expect(ids).toEqual(expect.arrayContaining(['trust.sandboxDefault', 'trust.executionSandbox', 'trust.approvalMode', 'trust.redactSecrets']));
    expect(findConfigSetting('trust.approvalMode')?.sensitivity).toBe('sensitive');
    expect(findConfigSetting('trust.sandboxDefault')?.sensitivity).toBe('normal');
  });

  it('exposes the LLM-facing contract for every setting', () => {
    const forLlm = configSettingsSchemaForLlm();
    expect(forLlm.length).toBe(CONFIG_SETTINGS_REGISTRY.length);
    for (const entry of forLlm) {
      expect(entry.description.length).toBeGreaterThan(20);
      expect(entry.acceptedValues).toBeTruthy();
    }
  });
});

describe('writeConfigSetting (single governed path)', () => {
  let root: string;

  beforeEach(() => {
    root = makeTempRoot('zavorth-settings-');
  });

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('applies a normal setting, audits and records metrics', () => {
    const outcome = writeConfigSetting({ root, settingId: 'trust.sandboxDefault', value: 'worktree', channel: 'conversation', origin: 'agent', actorId: 'a' });
    expect(outcome.ok).toBe(true);
    expect(outcome.newValue).toBe('worktree');
    const ledger = new ConfigAuditLedger({ projectRoot: root });
    expect(ledger.verify().valid).toBe(true);
    expect(ledger.tail(5).some((entry) => entry.field === 'trust.sandboxDefault' && entry.newValue === 'worktree')).toBe(true);
  });

  it('rejects unknown settings and invalid values with guidance', () => {
    const unknown = writeConfigSetting({ root, settingId: 'nope.mode', value: 'x', channel: 'cli', origin: 'operator' });
    expect(unknown.status).toBe('invalid');
    expect(unknown.reasons[0]).toContain('Known settings');
    const invalid = writeConfigSetting({ root, settingId: 'trust.sandboxDefault', value: 'banana', channel: 'cli', origin: 'operator' });
    expect(invalid.status).toBe('invalid');
    expect(invalid.reasons.join(' ')).toContain('Accepted');
  });

  it('blocks sensitive settings from conversation without ticket/token and applies with one', () => {
    const blocked = writeConfigSetting({ root, settingId: 'trust.approvalMode', value: 'off', channel: 'conversation', origin: 'agent', actorId: 'a' });
    expect(blocked.status).toBe('blocked');
    expect(blocked.rule).toBe('config-setting/sensitive-requires-out-of-band');

    const viaTicket = writeConfigSetting({
      root,
      settingId: 'trust.approvalMode',
      value: 'smart',
      channel: 'conversation',
      origin: 'agent',
      actorId: 'a',
      approvalTicketId: 'cfgap-test-1',
    });
    expect(viaTicket.status).toBe('applied');
    const ledger = new ConfigAuditLedger({ projectRoot: root });
    const entry = ledger.tail(5).find((record) => record.field === 'trust.approvalMode');
    expect(entry?.approvalTicketId).toBe('cfgap-test-1');
  });

  it('cli channel bypasses the conversational sensitive restriction (operator is the source)', () => {
    const outcome = writeConfigSetting({ root, settingId: 'trust.approvalMode', value: 'smart', channel: 'cli', origin: 'operator', actorId: 'operator' });
    expect(outcome.ok).toBe(true);
  });
});

describe('config.settings actions', () => {
  let root: string;

  beforeEach(() => {
    root = makeTempRoot('zavorth-settings-action-');
  });

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('list exposes the full contract', async () => {
    const outcome = await configSettingsListHandler(makeInput(root, 'action.status', {}));
    expect(outcome.status).toBe('ok');
    expect(outcome.lines.join(' ')).toContain('trust.sandboxDefault');
  });

  it('set applies a normal setting conversationally', async () => {
    const outcome = await configSettingsSetHandler(makeInput(root, 'action.apply', { setting: 'trust.sandboxDefault', value: 'worktree' }));
    expect(outcome.status).toBe('applied');
  });

  it('set blocks a sensitive setting without token and issues a ticket on request', async () => {
    const blocked = await configSettingsSetHandler(makeInput(root, 'action.apply', { setting: 'trust.approvalMode', value: 'off' }));
    expect(blocked.status).toBe('blocked');
    expect(blocked.lines.join(' ')).toContain('Two ways to proceed');

    const ticket = await configSettingsSetHandler(makeInput(root, 'action.apply', { setting: 'trust.approvalMode', value: 'off', requestApprovalTicket: true }));
    expect(ticket.status).toBe('approval_required');
    expect(ticket.data?.ticketId).toBeTruthy();

    const tokens = new (await import('../../src/shared/config/configApprovalTokens.js')).ConfigApprovalTokenStore({ projectRoot: root });
    const pending = tokens.listPending();
    expect(pending).toHaveLength(1);
  });

  it('set applies a sensitive setting with a valid out-of-band token', async () => {
    const tokens = new (await import('../../src/shared/config/configApprovalTokens.js')).ConfigApprovalTokenStore({ projectRoot: root });
    const issued = tokens.issue({ actionId: 'config.settings.set', scope: 'trust.approvalMode', mode: 'smart', field: 'trust.approvalMode' });
    const outcome = await configSettingsSetHandler(makeInput(root, 'action.apply', { setting: 'trust.approvalMode', value: 'smart', confirmationToken: issued.token }));
    expect(outcome.status).toBe('applied');
    expect(outcome.data?.approvalTicketId).toBeTruthy();
  });

  it('status surfaces external config drift after a manual file edit', async () => {
    fs.mkdirSync(path.join(root, '.zavorth'), { recursive: true });
    fs.writeFileSync(path.join(root, '.zavorth', 'cli-config.json'), JSON.stringify({ trust: {} }), 'utf8');
    const first = await configIsolationStatusHandler({
      actionId: 'config.isolation.status',
      operation: 'action.status',
      args: {},
      root,
      actorId: null,
      sourceSurface: 'test',
    } as never);
    expect(first.status).toBe('ok');
    fs.writeFileSync(path.join(root, '.zavorth', 'cli-config.json'), JSON.stringify({ trust: { sandboxDefault: 'worktree' } }), 'utf8');
    const second = await configIsolationStatusHandler({
      actionId: 'config.isolation.status',
      operation: 'action.status',
      args: {},
      root,
      actorId: null,
      sourceSurface: 'test',
    } as never);
    expect((second.data?.externalChange as { detected: boolean }).detected).toBe(true);
  });
});
