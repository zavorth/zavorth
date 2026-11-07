import path from 'path';
import { envString } from '@zavorth/config/runtimeEnv';

export type ZavorthCliMinimalRuntimeNamespaceInput = {
  command: string;
  restArgs: string[];
  projectRoot: string;
  logCliError: (message: string, title?: string) => Promise<void>;
  printCliPanel: (
    title: string,
    lines: string[],
    type?: 'default' | 'info' | 'success' | 'warning' | 'error',
  ) => Promise<number>;
  readDurationMsFlag: (argv: string[], name: string) => number | null;
  readNumberFlag: (argv: string[], name: string) => number | null;
  readStringFlag: (argv: string[], name: string) => string | null;
};

export async function runZavorthMinimalRuntimeNamespace(
  input: ZavorthCliMinimalRuntimeNamespaceInput,
): Promise<number | null> {
  const {
    command,
    restArgs,
    projectRoot,
    logCliError,
    printCliPanel,
    readDurationMsFlag,
    readNumberFlag,
    readStringFlag,
  } = input;

if (command === 'doctor' && ['capabilities', 'capability-registry'].includes(String(restArgs[0] || '').trim().toLowerCase())) {
  const { MinimalCapabilityRegistry } = await import('../../shared/runtime/core/MinimalCapabilityRegistry.js');
  const { MinimalRuntimeProfileRegistry } = await import('../../shared/runtime/core/MinimalRuntimeProfileRegistry.js');
  const profileArg = restArgs.find((arg) => arg.startsWith('--profile='))?.split('=').slice(1).join('=')
    || envString('ZAVORTH_RUNTIME_PROFILE')
    || envString('ZAVORTH_PROFILE')
    || 'minimal';
  const profileDir = restArgs.find((arg) => arg.startsWith('--profile-dir='))?.split('=').slice(1).join('=')
    || path.join(projectRoot, 'config', 'runtime-profiles');
  const profileSnapshot = new MinimalRuntimeProfileRegistry({ profileDir }).load(profileArg);
  const manifestDir = restArgs.find((arg) => arg.startsWith('--manifest-dir='))?.split('=').slice(1).join('=')
    || path.join(projectRoot, 'config', 'capability-manifests');
  const snapshot = new MinimalCapabilityRegistry({
    manifestDir,
    profileId: profileSnapshot.selectedProfile.id,
    bootOverrides: profileSnapshot.selectedProfile.capabilityBootOverrides,
  }).load();
  if (restArgs.includes('--json')) {
    process.stdout.write(`${JSON.stringify(snapshot, null, 2)}\n`);
  } else {
    await printCliPanel('Capability registry doctor', [
      `profile: ${profileSnapshot.selectedProfile.id}`,
      `budget: ${profileSnapshot.selectedProfile.budgetProfile}`,
      `total: ${snapshot.total}`,
      `boot: ${snapshot.activeOnBoot}`,
      `on-demand: ${snapshot.onDemand}`,
      `sidecars: ${snapshot.sidecars}`,
      `disabled: ${snapshot.disabled}`,
      `invalid: ${snapshot.invalid}`,
      '',
      `capabilities: ${snapshot.capabilities.map((capability) => `${capability.id}:${capability.boot}`).join(', ')}`,
    ], snapshot.invalid > 0 ? 'warning' : 'success');
  }
  return snapshot.invalid > 0 ? 1 : 0;
}

if (command === 'doctor' && ['profiles', 'runtime-profiles'].includes(String(restArgs[0] || '').trim().toLowerCase())) {
  const { MinimalRuntimeProfileRegistry } = await import('../../shared/runtime/core/MinimalRuntimeProfileRegistry.js');
  const profileArg = restArgs.find((arg) => arg.startsWith('--profile='))?.split('=').slice(1).join('=')
    || envString('ZAVORTH_RUNTIME_PROFILE')
    || envString('ZAVORTH_PROFILE')
    || 'minimal';
  const profileDir = restArgs.find((arg) => arg.startsWith('--profile-dir='))?.split('=').slice(1).join('=')
    || path.join(projectRoot, 'config', 'runtime-profiles');
  const snapshot = new MinimalRuntimeProfileRegistry({ profileDir }).load(profileArg);
  if (restArgs.includes('--json')) {
    process.stdout.write(`${JSON.stringify(snapshot, null, 2)}\n`);
  } else {
    const selected = snapshot.selectedProfile;
    await printCliPanel('Runtime profile doctor', [
      `selected: ${selected.id}`,
      `budget: ${selected.budgetProfile}`,
      `posture: ${selected.resourcePosture}`,
      `polling: ${selected.pollingMode}`,
      `maintenance: ${selected.maintenanceMode}`,
      `sidecars: ${selected.maxActiveSidecars}`,
      '',
      `overrides: ${Object.entries(selected.capabilityBootOverrides).map(([id, boot]) => `${id}:${boot}`).join(', ')}`,
    ], snapshot.invalid > 0 ? 'warning' : 'success');
  }
  return snapshot.invalid > 0 ? 1 : 0;
}

if (command === 'doctor' && ['contracts', 'runtime-contracts'].includes(String(restArgs[0] || '').trim().toLowerCase())) {
  const { MinimalRuntimeContractService } = await import('../../shared/runtime/core/MinimalRuntimeContractService.js');
  const profileArg = restArgs.find((arg) => arg.startsWith('--profile='))?.split('=').slice(1).join('=')
    || envString('ZAVORTH_RUNTIME_PROFILE')
    || envString('ZAVORTH_PROFILE')
    || 'minimal';
  const manifestDir = restArgs.find((arg) => arg.startsWith('--manifest-dir='))?.split('=').slice(1).join('=')
    || path.join(projectRoot, 'config', 'capability-manifests');
  const profileDir = restArgs.find((arg) => arg.startsWith('--profile-dir='))?.split('=').slice(1).join('=')
    || path.join(projectRoot, 'config', 'runtime-profiles');
  const report = new MinimalRuntimeContractService({
    projectRoot,
    manifestDir,
    profileDir,
  }).buildReport(profileArg);
  if (restArgs.includes('--json')) {
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  } else {
    await printCliPanel('Runtime contract doctor', [
      `status: ${report.status}`,
      `selected profile: ${report.selectedProfileId}`,
      `capabilities: declared ${report.capabilitySummary.declared} | manifest ${report.capabilitySummary.manifest} | boot ${report.capabilitySummary.activeOnBoot} | sidecars ${report.capabilitySummary.sidecars}`,
      `profiles: total ${report.profileSummary.total} | invalid ${report.profileSummary.invalid}`,
      '',
      ...report.issues.slice(0, 12).map((issue) => `! ${issue.severity} ${issue.id} ${issue.subject}: ${issue.message}`),
    ], report.status === 'failed' ? 'error' : report.status === 'warning' ? 'warning' : 'success');
  }
  return report.status === 'failed' || (restArgs.includes('--strict') && report.status === 'warning') ? 1 : 0;
}

if (command === 'doctor' && ['activation', 'capability-activation'].includes(String(restArgs[0] || '').trim().toLowerCase())) {
  const { MinimalCapabilityActivationPlanner } = await import('../../shared/runtime/core/MinimalCapabilityActivationPlanner.js');
  const profileArg = restArgs.find((arg) => arg.startsWith('--profile='))?.split('=').slice(1).join('=')
    || envString('ZAVORTH_RUNTIME_PROFILE')
    || envString('ZAVORTH_PROFILE')
    || 'minimal';
  const manifestDir = restArgs.find((arg) => arg.startsWith('--manifest-dir='))?.split('=').slice(1).join('=')
    || path.join(projectRoot, 'config', 'capability-manifests');
  const profileDir = restArgs.find((arg) => arg.startsWith('--profile-dir='))?.split('=').slice(1).join('=')
    || path.join(projectRoot, 'config', 'runtime-profiles');
  const capabilityId = restArgs.find((arg) => arg.startsWith('--capability='))?.split('=').slice(1).join('=');
  const planner = new MinimalCapabilityActivationPlanner({
    projectRoot,
    manifestDir,
    profileDir,
    dataDir: path.join(projectRoot, 'data', 'runtime'),
  });
  if (capabilityId) {
    const result = await planner.activate(capabilityId, {
      profile: profileArg,
      apply: restArgs.includes('--apply'),
      operation: restArgs.includes('--apply') ? 'activate' : 'plan',
    });
    if (restArgs.includes('--json')) {
      process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    } else {
      await printCliPanel('Capability activation doctor', [
        `profile: ${result.plan.profileId}`,
        `capability: ${result.plan.capabilityId}`,
        `status: ${result.plan.status}`,
        `mode: ${result.plan.mode}`,
        `action: ${result.plan.action}`,
        `result: ${result.message}`,
      ], ['blocked', 'missing'].includes(result.plan.status) ? 'warning' : 'success');
    }
    return restArgs.includes('--strict') && ['blocked', 'missing'].includes(result.plan.status) ? 1 : 0;
  }
  const report = planner.buildReport(profileArg);
  if (restArgs.includes('--json')) {
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  } else {
    await printCliPanel('Capability activation doctor', [
      `status: ${report.status}`,
      `profile: ${report.profileId}`,
      `contract: ${report.contractStatus}`,
      `plans: total ${report.total} | active ${report.active} | ready ${report.ready} | manual ${report.manual} | disabled ${report.disabled} | invalid enabled ${report.invalidEnabled}`,
    ], report.status === 'failed' ? 'error' : report.invalidEnabled > 0 ? 'warning' : 'success');
  }
  return report.status === 'failed' || (restArgs.includes('--strict') && report.invalidEnabled > 0) ? 1 : 0;
}

if (command === 'doctor' && ['activation-ledger', 'activation-receipts', 'receipts'].includes(String(restArgs[0] || '').trim().toLowerCase())) {
  const { MinimalCapabilityActivationLedger } = await import('../../shared/runtime/core/MinimalCapabilityActivationLedger.js');
  const profileArg = restArgs.find((arg) => arg.startsWith('--profile='))?.split('=').slice(1).join('=');
  const capabilityId = restArgs.find((arg) => arg.startsWith('--capability='))?.split('=').slice(1).join('=');
  const ledgerFile = restArgs.find((arg) => arg.startsWith('--ledger-file='))?.split('=').slice(1).join('=')
    || path.join(projectRoot, 'data', 'runtime', 'capability-activation-ledger.jsonl');
  const limit = readNumberFlag(restArgs, 'limit') || 20;
  const snapshot = new MinimalCapabilityActivationLedger({
    projectRoot,
    dataDir: path.join(projectRoot, 'data', 'runtime'),
    ledgerFile,
  }).buildSnapshot({ profile: profileArg || null, capability: capabilityId || null, limit });
  if (restArgs.includes('--json')) {
    process.stdout.write(`${JSON.stringify(snapshot, null, 2)}\n`);
  } else {
    await printCliPanel('Capability activation ledger', [
      `status: ${snapshot.status}`,
      `exists: ${snapshot.exists}`,
      `total: ${snapshot.total}`,
      `returned: ${snapshot.returned}`,
      `invalid lines: ${snapshot.invalidLines}`,
      `counts: plan ${snapshot.counts.plan} | activate ${snapshot.counts.activate} | dry-run ${snapshot.counts.dryRun} | applied ${snapshot.counts.applied}`,
      '',
      ...snapshot.receipts.slice(0, 10).map((receipt) =>
        `- ${receipt.createdAt} ${receipt.operation}/${receipt.profileId}/${receipt.capabilityId}: ${receipt.status}/${receipt.mode}`,
      ),
    ], snapshot.invalidLines > 0 ? 'warning' : 'success');
  }
  return restArgs.includes('--strict') && snapshot.invalidLines > 0 ? 1 : 0;
}

if (command === 'doctor' && ['activation-replay', 'activation-rollback', 'replay'].includes(String(restArgs[0] || '').trim().toLowerCase())) {
  const { MinimalCapabilityActivationReplayService } = await import('../../shared/runtime/core/MinimalCapabilityActivationReplayService.js');
  const action = String(restArgs[0] || '').trim().toLowerCase() === 'activation-rollback' || restArgs.includes('--rollback') ? 'rollback'
    : 'replay';
  const profileArg = restArgs.find((arg) => arg.startsWith('--profile='))?.split('=').slice(1).join('=');
  const capabilityId = restArgs.find((arg) => arg.startsWith('--capability='))?.split('=').slice(1).join('=');
  const receiptId = restArgs.find((arg) => arg.startsWith('--receipt-id='))?.split('=').slice(1).join('=');
  const ledgerFile = restArgs.find((arg) => arg.startsWith('--ledger-file='))?.split('=').slice(1).join('=')
    || path.join(projectRoot, 'data', 'runtime', 'capability-activation-ledger.jsonl');
  const limit = readNumberFlag(restArgs, 'limit') || 20;
  const service = new MinimalCapabilityActivationReplayService({
    projectRoot,
    dataDir: path.join(projectRoot, 'data', 'runtime'),
    ledgerFile,
  });
  if (restArgs.includes('--execute') || restArgs.includes('--apply')) {
    const result = await service.execute(action, {
      profile: profileArg || null,
      capability: capabilityId || null,
      receiptId: receiptId || null,
      limit,
      apply: restArgs.includes('--apply'),
    });
    if (restArgs.includes('--json')) {
      process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    } else {
      await printCliPanel('Capability activation replay', [
        `action: ${result.action}`,
        `apply: ${result.apply}`,
        `status: ${result.plan.status}`,
        `executable: ${result.plan.executable}`,
        `command: ${result.plan.command}`,
        `result: ${result.message}`,
      ], ['blocked', 'missing'].includes(result.plan.status) ? 'warning' : 'success');
    }
    return restArgs.includes('--strict') && ['blocked', 'missing'].includes(result.plan.status) ? 1 : 0;
  }
  const report = service.buildReport(action, {
    profile: profileArg || null,
    capability: capabilityId || null,
    receiptId: receiptId || null,
    limit,
  });
  if (restArgs.includes('--json')) {
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  } else {
    await printCliPanel('Capability activation replay', [
      `action: ${report.action}`,
      `status: ${report.status}`,
      `total: ${report.total}`,
      `ready: ${report.ready}`,
      `noop: ${report.noop}`,
      `manual: ${report.manual}`,
      '',
      ...report.plans.slice(0, 10).map((plan) => `- ${plan.profileId}/${plan.capabilityId}: ${plan.status} | ${plan.message}`),
    ], report.status === 'failed' || report.blocked > 0 ? 'warning' : 'success');
  }
  return report.status === 'failed' || (restArgs.includes('--strict') && report.blocked > 0) ? 1 : 0;
}

if (command === 'doctor' && ['retention', 'runtime-retention'].includes(String(restArgs[0] || '').trim().toLowerCase())) {
  const { MinimalRuntimeRetentionService } = await import('../../shared/runtime/core/MinimalRuntimeRetentionService.js');
  const dataDir = restArgs.find((arg) => arg.startsWith('--data-dir='))?.split('=').slice(1).join('=')
    || path.join(projectRoot, 'data', 'runtime');
  const report = new MinimalRuntimeRetentionService({
    projectRoot,
    dataDir,
    policy: {
      ...(readNumberFlag(restArgs, 'max-activation-receipts') !== null
        ? { maxActivationReceipts: readNumberFlag(restArgs, 'max-activation-receipts') as number }
        : {}),
      ...(readNumberFlag(restArgs, 'max-jsonl-kb') !== null
        ? { maxGenericJsonlBytes: (readNumberFlag(restArgs, 'max-jsonl-kb') as number) * 1024 }
        : {}),
    },
  }).buildReport({ apply: restArgs.includes('--apply') });
  if (restArgs.includes('--json')) {
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  } else {
    await printCliPanel('Runtime retention doctor', [
      `status: ${report.status}`,
      `applied: ${report.applied}`,
      `files: ${report.totals.files}`,
      `bytes: ${report.totals.bytes}`,
      `actions: planned ${report.totals.planned} | manual ${report.totals.manual} | applied ${report.totals.applied} | skipped ${report.totals.skipped} | errors ${report.totals.errors}`,
      '',
      ...report.actions.filter((action) => action.status !== 'kept').slice(0, 12)
        .map((action) => `- ${action.status} ${path.basename(action.filePath)}: ${action.message}`),
    ], report.status === 'failed' || report.totals.errors > 0 ? 'warning' : 'success');
  }
  return report.status === 'failed' || (restArgs.includes('--strict') && report.totals.errors > 0) ? 1 : 0;
}

if (command === 'doctor' && ['mode', 'runtime-mode', 'mode-governor'].includes(String(restArgs[0] || '').trim().toLowerCase())) {
  const { MinimalRuntimeModeGovernor } = await import('../../shared/runtime/core/MinimalRuntimeModeGovernor.js');
  const governor = new MinimalRuntimeModeGovernor({
    projectRoot,
    dataDir: path.join(projectRoot, 'data', 'runtime'),
    manifestDir: path.join(projectRoot, 'config', 'capability-manifests'),
    profileDir: path.join(projectRoot, 'config', 'runtime-profiles'),
  });
  if (restArgs.includes('--ledger')) {
    const snapshot = governor.buildLedgerSnapshot({
      limit: readNumberFlag(restArgs, 'limit') || 20,
    });
    if (restArgs.includes('--json')) {
      process.stdout.write(`${JSON.stringify(snapshot, null, 2)}\n`);
    } else {
      await printCliPanel('Runtime mode ledger', [
        `status: ${snapshot.status}`,
        `total: ${snapshot.total}`,
        `active: ${snapshot.active}`,
        `released: ${snapshot.released}`,
        `dry-run: ${snapshot.dryRun}`,
        '',
        ...snapshot.leases.slice(0, 10).map((lease) => `- ${lease.id}: ${lease.status} ${lease.fromProfile}->${lease.toProfile} ${lease.capabilityId} expires=${lease.expiresAt}`),
      ], snapshot.status === 'failed' ? 'error' : 'success');
    }
    return snapshot.status === 'failed' ? 1 : 0;
  }
  const plan = governor.plan({
    fromProfile: readStringFlag(restArgs, 'from') || readStringFlag(restArgs, 'profile') || envString('ZAVORTH_RUNTIME_PROFILE') || envString('ZAVORTH_PROFILE') || 'safe-8gb',
    toProfile: readStringFlag(restArgs, 'to'),
    capability: readStringFlag(restArgs, 'capability') || String(restArgs[1] || 'browser'),
    reason: readStringFlag(restArgs, 'reason'),
    ttlMs: readDurationMsFlag(restArgs, 'ttl'),
  });
  if (restArgs.includes('--json')) {
    process.stdout.write(`${JSON.stringify(plan, null, 2)}\n`);
  } else {
    await printCliPanel('Runtime mode governor', [
      `status: ${plan.status}`,
      `action: ${plan.action}`,
      `profile: ${plan.fromProfile} -> ${plan.toProfile}`,
      `capability: ${plan.capabilityId}`,
      `ttl: ${plan.ttlMs}ms`,
      `expires: ${plan.expiresAt}`,
      `budget: ${plan.budgetOk ? 'ok' : 'blocked'}`,
      `result: ${plan.message}`,
    ], ['blocked', 'missing'].includes(plan.status) ? 'warning' : 'success');
  }
  return ['blocked', 'missing'].includes(plan.status) ? 1 : 0;
}

if (command === 'capability' && ['plan', 'activate', 'replay', 'rollback'].includes(String(restArgs[0] || '').trim().toLowerCase())) {
  if (['replay', 'rollback'].includes(String(restArgs[0] || '').trim().toLowerCase())) {
    const { MinimalCapabilityActivationReplayService } = await import('../../shared/runtime/core/MinimalCapabilityActivationReplayService.js');
    const action = String(restArgs[0] || '').trim().toLowerCase() === 'rollback' ? 'rollback' : 'replay';
    const capabilityId = String(restArgs[1] || '').trim();
    const profileArg = restArgs.find((arg) => arg.startsWith('--profile='))?.split('=').slice(1).join('=')
      || envString('ZAVORTH_RUNTIME_PROFILE')
      || envString('ZAVORTH_PROFILE')
      || null;
    const result = await new MinimalCapabilityActivationReplayService({
      projectRoot,
      dataDir: path.join(projectRoot, 'data', 'runtime'),
      ledgerFile: path.join(projectRoot, 'data', 'runtime', 'capability-activation-ledger.jsonl'),
    }).execute(action, {
      profile: profileArg,
      capability: capabilityId || null,
      apply: restArgs.includes('--apply'),
    });
    if (restArgs.includes('--json')) {
      process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    } else {
      await printCliPanel('Capability replay', [
        `action: ${result.action}`,
        `profile: ${result.plan.profileId}`,
        `capability: ${result.plan.capabilityId}`,
        `status: ${result.plan.status}`,
        `command: ${result.plan.command}`,
        `result: ${result.message}`,
      ], ['blocked', 'missing'].includes(result.plan.status) ? 'warning' : 'success');
    }
    return ['blocked', 'missing'].includes(result.plan.status) ? 1 : 0;
  }
  const { MinimalCapabilityActivationPlanner } = await import('../../shared/runtime/core/MinimalCapabilityActivationPlanner.js');
  const action = String(restArgs[0] || '').trim().toLowerCase();
  const capabilityId = String(restArgs[1] || '').trim();
  if (!capabilityId) {
    await logCliError('Provide the capability id.', 'Usage Error');
    return 1;
  }
  const profileArg = restArgs.find((arg) => arg.startsWith('--profile='))?.split('=').slice(1).join('=')
    || envString('ZAVORTH_RUNTIME_PROFILE')
    || envString('ZAVORTH_PROFILE')
    || 'minimal';
  const planner = new MinimalCapabilityActivationPlanner({
    projectRoot,
    manifestDir: path.join(projectRoot, 'config', 'capability-manifests'),
    profileDir: path.join(projectRoot, 'config', 'runtime-profiles'),
    dataDir: path.join(projectRoot, 'data', 'runtime'),
  });
  const result = action === 'activate'
    ? await planner.activate(capabilityId, {
      profile: profileArg,
      apply: restArgs.includes('--apply'),
      operation: 'activate',
    })
    : await planner.activate(capabilityId, {
      profile: profileArg,
      apply: false,
      operation: 'plan',
    });
  if (restArgs.includes('--json')) {
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  } else {
    await printCliPanel('Capability activation', [
      `profile: ${result.plan.profileId}`,
      `capability: ${result.plan.capabilityId}`,
      `status: ${result.plan.status}`,
      `mode: ${result.plan.mode}`,
      `action: ${result.plan.action}`,
      `result: ${result.message}`,
    ], ['blocked', 'missing'].includes(result.plan.status) ? 'warning' : 'success');
  }
  return ['blocked', 'missing'].includes(result.plan.status) ? 1 : 0;
}

if (command === 'mode' && ['plan', 'elevate', 'release'].includes(String(restArgs[0] || '').trim().toLowerCase())) {
  const { MinimalRuntimeModeGovernor } = await import('../../shared/runtime/core/MinimalRuntimeModeGovernor.js');
  const action = String(restArgs[0] || '').trim().toLowerCase();
  const governor = new MinimalRuntimeModeGovernor({
    projectRoot,
    dataDir: path.join(projectRoot, 'data', 'runtime'),
    manifestDir: path.join(projectRoot, 'config', 'capability-manifests'),
    profileDir: path.join(projectRoot, 'config', 'runtime-profiles'),
  });
  if (action === 'plan') {
    const plan = governor.plan({
      fromProfile: readStringFlag(restArgs, 'from') || readStringFlag(restArgs, 'profile') || envString('ZAVORTH_RUNTIME_PROFILE') || envString('ZAVORTH_PROFILE') || 'safe-8gb',
      toProfile: readStringFlag(restArgs, 'to'),
      capability: readStringFlag(restArgs, 'capability') || String(restArgs[1] || 'browser'),
      reason: readStringFlag(restArgs, 'reason'),
      ttlMs: readDurationMsFlag(restArgs, 'ttl'),
    });
    if (restArgs.includes('--json')) {
      process.stdout.write(`${JSON.stringify(plan, null, 2)}\n`);
    } else {
      await printCliPanel('Runtime mode plan', [
        `status: ${plan.status}`,
        `action: ${plan.action}`,
        `profile: ${plan.fromProfile} -> ${plan.toProfile}`,
        `capability: ${plan.capabilityId}`,
        `result: ${plan.message}`,
      ], ['blocked', 'missing'].includes(plan.status) ? 'warning' : 'success');
    }
    return ['blocked', 'missing'].includes(plan.status) ? 1 : 0;
  }
  const result = action === 'release'
    ? governor.release(String(restArgs[1] || readStringFlag(restArgs, 'lease') || '').trim(), {
      apply: restArgs.includes('--apply'),
      reason: readStringFlag(restArgs, 'reason'),
    })
    : governor.elevate({
      fromProfile: readStringFlag(restArgs, 'from') || readStringFlag(restArgs, 'profile') || envString('ZAVORTH_RUNTIME_PROFILE') || envString('ZAVORTH_PROFILE') || 'safe-8gb',
      toProfile: readStringFlag(restArgs, 'to'),
      capability: readStringFlag(restArgs, 'capability') || String(restArgs[1] || 'browser'),
      reason: readStringFlag(restArgs, 'reason'),
      ttlMs: readDurationMsFlag(restArgs, 'ttl'),
      apply: restArgs.includes('--apply'),
    });
  if (restArgs.includes('--json')) {
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  } else {
    await printCliPanel('Runtime mode', [
      `applied: ${result.applied}`,
      `dry-run: ${result.dryRun}`,
      `status: ${result.plan.status}`,
      `action: ${result.plan.action}`,
      `lease: ${result.lease?.id || 'none'}`,
      `profile: ${result.plan.fromProfile} -> ${result.plan.toProfile}`,
      `return profile: ${result.plan.returnProfile}`,
      `result: ${result.message}`,
    ], ['blocked', 'missing'].includes(result.plan.status) ? 'warning' : 'success');
  }
  return ['blocked', 'missing'].includes(result.plan.status) ? 1 : 0;
}

if (command === 'doctor' && ['sidecars', 'sidecar-manager'].includes(String(restArgs[0] || '').trim().toLowerCase())) {
  const { MinimalCapabilityRegistry } = await import('../../shared/runtime/core/MinimalCapabilityRegistry.js');
  const { MinimalRuntimeProfileRegistry } = await import('../../shared/runtime/core/MinimalRuntimeProfileRegistry.js');
  const { MinimalSidecarManager } = await import('../../shared/runtime/core/MinimalSidecarManager.js');
  const profileArg = restArgs.find((arg) => arg.startsWith('--profile='))?.split('=').slice(1).join('=')
    || envString('ZAVORTH_RUNTIME_PROFILE')
    || envString('ZAVORTH_PROFILE')
    || 'minimal';
  const profileSnapshot = new MinimalRuntimeProfileRegistry({
    profileDir: path.join(projectRoot, 'config', 'runtime-profiles'),
  }).load(profileArg);
  const capabilityRegistry = new MinimalCapabilityRegistry({
    manifestDir: path.join(projectRoot, 'config', 'capability-manifests'),
    profileId: profileSnapshot.selectedProfile.id,
    bootOverrides: profileSnapshot.selectedProfile.capabilityBootOverrides,
  }).load();
  const snapshot = await new MinimalSidecarManager({
    projectRoot,
    dataDir: path.join(projectRoot, 'data', 'runtime'),
    runtimeProfile: profileSnapshot.selectedProfile,
    capabilityRegistry,
  }).inspectLive();
  if (restArgs.includes('--json')) {
    process.stdout.write(`${JSON.stringify(snapshot, null, 2)}\n`);
  } else {
    await printCliPanel('Sidecar manager doctor', [
      `profile: ${snapshot.profileId}`,
      `total: ${snapshot.total}`,
      `launchable: ${snapshot.launchable}`,
      `running: ${snapshot.running}`,
      `ready: ${snapshot.ready}`,
      '',
      ...snapshot.sidecars.map((sidecar) => `- ${sidecar.id}: ${sidecar.state} | launchable=${sidecar.launchable} | ${sidecar.message}`),
    ], snapshot.ready === snapshot.total ? 'success' : 'warning');
  }
  return 0;
}

if (command === 'sidecar' && ['start', 'stop'].includes(String(restArgs[0] || '').trim().toLowerCase())) {
  const { MinimalCapabilityRegistry } = await import('../../shared/runtime/core/MinimalCapabilityRegistry.js');
  const { MinimalRuntimeProfileRegistry } = await import('../../shared/runtime/core/MinimalRuntimeProfileRegistry.js');
  const { MinimalSidecarManager } = await import('../../shared/runtime/core/MinimalSidecarManager.js');
  const action = String(restArgs[0] || '').trim().toLowerCase();
  const sidecarId = String(restArgs[1] || '').trim();
  if (!sidecarId) {
    await logCliError('Provide the sidecar id.', 'Usage Error');
    return 1;
  }
  const profileArg = restArgs.find((arg) => arg.startsWith('--profile='))?.split('=').slice(1).join('=')
    || envString('ZAVORTH_RUNTIME_PROFILE')
    || envString('ZAVORTH_PROFILE')
    || 'desktop';
  const profileSnapshot = new MinimalRuntimeProfileRegistry({
    profileDir: path.join(projectRoot, 'config', 'runtime-profiles'),
  }).load(profileArg);
  const capabilityRegistry = new MinimalCapabilityRegistry({
    manifestDir: path.join(projectRoot, 'config', 'capability-manifests'),
    profileId: profileSnapshot.selectedProfile.id,
    bootOverrides: profileSnapshot.selectedProfile.capabilityBootOverrides,
  }).load();
  const manager = new MinimalSidecarManager({
    projectRoot,
    dataDir: path.join(projectRoot, 'data', 'runtime'),
    runtimeProfile: profileSnapshot.selectedProfile,
    capabilityRegistry,
  });
  const result = action === 'start'
    ? await manager.start(sidecarId, { dryRun: !restArgs.includes('--apply') })
    : await manager.stop(sidecarId, { dryRun: !restArgs.includes('--apply') });
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  return 0;
}

if (command === 'browser' && [
  'health',
  'navigate',
  'screenshot',
  'extract-text',
  'click',
  'type',
  'close',
  'shutdown',
].includes(String(restArgs[0] || '').trim().toLowerCase())) {
  const { MinimalBrowserSidecarClient } = await import('../../shared/runtime/core/MinimalBrowserSidecarClient.js');
  const action = String(restArgs[0] || '').trim().toLowerCase();
  const baseUrl = restArgs.find((arg) => arg.startsWith('--base-url='))?.split('=').slice(1).join('=');
  const timeoutMs = Number(restArgs.find((arg) => arg.startsWith('--timeout-ms='))?.split('=').slice(1).join('=') || 30_000);
  const client = new MinimalBrowserSidecarClient({ baseUrl, timeoutMs });
  let result: unknown;
  if (action === 'health') {
    result = await client.health();
  } else if (action === 'navigate') {
    const url = restArgs[1] || restArgs.find((arg) => arg.startsWith('--url='))?.split('=').slice(1).join('=');
    if (!url) {
      await logCliError('Provide the URL to navigate.', 'Browser Sidecar Error');
      return 1;
    }
    result = await client.navigate(url, {
      waitUntil: restArgs.find((arg) => arg.startsWith('--wait-until='))?.split('=').slice(1).join('='),
      timeoutMs,
    });
  } else if (action === 'screenshot') {
    result = await client.screenshot({
      fullPage: !restArgs.includes('--viewport-only'),
      base64: restArgs.includes('--base64'),
    });
  } else if (action === 'extract-text') {
    result = await client.extractText({
      maxChars: Number(restArgs.find((arg) => arg.startsWith('--max-chars='))?.split('=').slice(1).join('=') || 20_000),
      timeoutMs,
    });
  } else if (action === 'click') {
    const selector = restArgs[1] || restArgs.find((arg) => arg.startsWith('--selector='))?.split('=').slice(1).join('=');
    if (!selector) {
      await logCliError('Provide the selector to click.', 'Browser Sidecar Error');
      return 1;
    }
    result = await client.click(selector, { timeoutMs });
  } else if (action === 'type') {
    const selector = restArgs[1] || restArgs.find((arg) => arg.startsWith('--selector='))?.split('=').slice(1).join('=');
    const text = restArgs[2] || restArgs.find((arg) => arg.startsWith('--text='))?.split('=').slice(1).join('=') || '';
    if (!selector) {
      await logCliError('Provide the selector to type into.', 'Browser Sidecar Error');
      return 1;
    }
    result = await client.type(selector, text, { timeoutMs });
  } else if (action === 'close') {
    result = await client.close();
  } else {
    result = await client.shutdown();
  }
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  return 0;
}


  return null;
}
