import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ConfigWatchService } from '../../src/shared/config/configWatch.js';
import { ConfigAuditLedger } from '../../src/shared/config/configAuditLedger.js';
import { configIsolationStatusHandler } from '../../src/domain/execution/infrastructure/actions/ZavorthActionHandlersConfigIsolation.js';
import { configAuditHandler } from '../../src/domain/execution/infrastructure/actions/ZavorthActionHandlersConfigAudit.js';
import { writeConfigSetting } from '../../src/shared/config/configSettings.js';

function makeTempRoot(prefix: string): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function statusHandler(root: string): Promise<ReturnType<typeof configIsolationStatusHandler>> {
  return configIsolationStatusHandler({
    actionId: 'config.isolation.status',
    operation: 'action.status',
    args: {},
    root,
    actorId: null,
    sourceSurface: 'test',
  } as never);
}

describe('external config drift is detected, recorded and surfaced', () => {
  let root: string;

  beforeEach(() => {
    root = makeTempRoot('zavorth-extdrift-');
    fs.mkdirSync(path.join(root, '.zavorth'), { recursive: true });
    fs.writeFileSync(path.join(root, '.zavorth', 'cli-config.json'), JSON.stringify({ trust: {} }), 'utf8');
  });

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('status records the external change into the tamper-evident ledger', async () => {
    const first = await statusHandler(root);
    expect(first.status).toBe('ok');
    expect((first.data?.externalChange as { detected: boolean }).detected).toBe(false);

    fs.writeFileSync(path.join(root, '.zavorth', 'cli-config.json'), JSON.stringify({ trust: { sandboxDefault: 'worktree' } }), 'utf8');
    const second = await statusHandler(root);
    expect((second.data?.externalChange as { detected: boolean }).detected).toBe(true);
    expect((second.data?.externalChange as { rule: string }).rule).toBe('config-watch/external-change');

    const ledger = new ConfigAuditLedger({ projectRoot: root });
    expect(ledger.verify().valid).toBe(true);
    const entry = ledger.tail(5).find((record) => record.eventType === 'config.external.detected');
    expect(entry).toBeDefined();
    expect(entry?.origin).toBe('system');

    const third = await statusHandler(root);
    expect((third.data?.externalChange as { detected: boolean }).detected).toBe(false);
  });

  it('governed write records the drift before re-baselining on top of it', async () => {
    const watch = new ConfigWatchService({ projectRoot: root });
    watch.detectExternalChange();
    fs.writeFileSync(path.join(root, '.zavorth', 'cli-config.json'), JSON.stringify({ trust: { executionSandbox: 'container' } }), 'utf8');

    const outcome = writeConfigSetting({ root, settingId: 'trust.executionSandbox', value: 'microvm', channel: 'cli', origin: 'operator', actorId: 'operator' });
    expect(outcome.ok).toBe(true);

    const ledger = new ConfigAuditLedger({ projectRoot: root });
    const events = ledger.tail(10).map((entry) => entry.eventType);
    expect(events).toContain('config.external.detected');
    expect(events).toContain('config.set');
    expect(ledger.verify().valid).toBe(true);
  });

  it('config.audit surfaces and records the drift', async () => {
    const watch = new ConfigWatchService({ projectRoot: root });
    watch.detectExternalChange();
    fs.writeFileSync(path.join(root, '.zavorth', 'cli-config.json'), JSON.stringify({ trust: { approvalMode: 'smart' } }), 'utf8');

    const outcome = await configAuditHandler(makeInput(root));
    expect(outcome.data?.externalChangeDetected).toBe(true);
    const ledger = new ConfigAuditLedger({ projectRoot: root });
    expect(ledger.tail(5).some((entry) => entry.eventType === 'config.external.detected')).toBe(true);
  });
});

function makeInput(root: string, args: Record<string, unknown>): Parameters<typeof configAuditHandler>[0] {
  return {
    actionId: 'config.audit',
    operation: 'action.status',
    args,
    root,
    actorId: 'test-operator',
    sourceSurface: 'test',
  } as never;
}
