import type { CliExecutionResult } from '../ZavorthCliContract.js';
import type { CommandExecutionParams } from '../descriptor/CommandDescriptorContract.js';
import {
  ResidentDeploymentService,
  type ResidentProvider,
} from '../../../domain/execution/resident/ResidentDeploymentService.js';

export async function handleZavorthDeployResidentCommand(
  params: CommandExecutionParams,
): Promise<CliExecutionResult> {
  const { args, flags, writer } = params;
  const sub = args[0]?.toLowerCase();

  const service = new ResidentDeploymentService();

  if (sub === 'status') {
    const status = service.getResidentStatus();
    if (flags.json) {
      const jsonStr = JSON.stringify(status, null, 2);
      writer.line(jsonStr);
      return { handled: true, ok: true, output: [jsonStr], error: null };
    }

    const lines = [
      'Zavorth Resident Status:',
      `  - Status: ${status.status}`,
      `  - Provider: ${status.provider ?? 'none'}`,
      `  - PID: ${status.pid ?? 'none'}`,
      `  - Heartbeat verified: ${status.verifiedHeartbeat ? 'yes' : 'no'}`,
      `  - Details: ${status.details}`,
    ];
    for (const line of lines) {
      writer.line(line);
    }
    return { handled: true, ok: true, output: lines, error: null };
  }

  // Expecting: zavorth deploy resident --provider vps|fly|render
  let providerStr = 'vps';
  let dryRun = false;
  let pair = false;
  let port = 3000;
  let domain: string | undefined;

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--provider' && args[i + 1]) {
      providerStr = args[i + 1].toLowerCase();
      i++;
    } else if (arg.startsWith('--provider=')) {
      providerStr = arg.split('=')[1].toLowerCase();
    } else if (arg === '--dry-run') {
      dryRun = true;
    } else if (arg === '--pair') {
      pair = true;
    } else if (arg === '--port' && args[i + 1]) {
      port = parseInt(args[i + 1], 10);
      i++;
    } else if (arg.startsWith('--port=')) {
      port = parseInt(arg.split('=')[1], 10);
    } else if (arg === '--domain' && args[i + 1]) {
      domain = args[i + 1];
      i++;
    } else if (arg.startsWith('--domain=')) {
      domain = arg.split('=')[1];
    }
  }

  if (!['vps', 'fly', 'render'].includes(providerStr)) {
    const errorMsg = `Invalid provider "${providerStr}". Supported providers: vps, fly, render`;
    if (flags.json) {
      writer.line(JSON.stringify({ ok: false, error: errorMsg }, null, 2));
    } else {
      writer.error(errorMsg);
    }
    return { handled: true, ok: false, output: [errorMsg], error: errorMsg };
  }

  const provider = providerStr as ResidentProvider;
  const result = service.deploy({
    provider,
    port,
    domain,
    dryRun,
    pair,
  });

  if (flags.json) {
    const jsonStr = JSON.stringify(result, null, 2);
    writer.line(jsonStr);
    return { handled: true, ok: true, output: [jsonStr], error: null };
  }

  const lines = [
    `Zavorth Resident Deployment (${result.mode})`,
    `Provider: ${result.provider}`,
    `Status: ${result.status}`,
    `Target Playbook: ${result.targetPlaybook}`,
    `Template Ref: ${result.templateRef}`,
    `Receipt ID: ${result.receiptId}`,
    'Instructions:',
    ...result.instructions.map((ins) => `  - ${ins}`),
  ];
  for (const line of lines) {
    writer.line(line);
  }

  return { handled: true, ok: true, output: lines, error: null };
}
