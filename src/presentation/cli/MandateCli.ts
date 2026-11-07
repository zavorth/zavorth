/**
 * Workspace task mandate CLI.
 *
 *   zavorth mandate revoke --workspace <id> [--reason <text>] [--yes] [--json]
 *   zavorth mandate --help
 *
 * Revoke requires an explicit confirmation (typing "revoke", or --yes for
 * non-interactive pipelines) and always leaves a signed receipt in the proof
 * ledger: the payload digest is HMAC-signed with the central tool-approval
 * signing key and appended as a durable proof event.
 */

import os from 'node:os';
import readline from 'node:readline/promises';
import {
  ProofLedgerService,
  defaultProofLedgerJsonlPath,
} from '../../domain/execution/infrastructure/proof/ProofLedgerService.js';
import {
  appendMandateRevocationReceiptToLedger,
  buildSignedMandateRevocationReceipt,
} from '../../domain/governance/infrastructure/attestation/MandateRevocationReceiptService.js';
import { WorkspaceTaskMandateService } from '../../domain/execution/application/WorkspaceTaskMandateService.js';
import { envString } from '@zavorth/config/runtimeEnv';

export interface MandateCliIO {
  ask(question: string): Promise<string>;
  write(line: string): void;
}

export interface MandateCliDeps {
  io?: MandateCliIO;
  now?: () => Date;
  ledger?: ProofLedgerService;
  mandateService?: Pick<WorkspaceTaskMandateService, 'getActiveMandate' | 'getProposedMandate' | 'revokeMandate'>;
}

function readOption(args: string[], name: string): string | null {
  const idx = args.indexOf(name);
  if (idx >= 0 && args[idx + 1] && !args[idx + 1].startsWith('--')) {
    return args[idx + 1];
  }
  const pref = `${name}=`;
  const hit = args.find((a) => a.startsWith(pref));
  return hit ? hit.slice(pref.length) : null;
}

function hasFlag(args: string[], name: string): boolean {
  return args.includes(name);
}

function printHelp(write: (line: string) => void): void {
  write('Zavorth workspace task mandate CLI');
  write('');
  write('Usage:');
  write('  zavorth mandate revoke --workspace <id> [--reason <text>] [--yes] [--json]');
  write('  zavorth mandate --help');
  write('');
  write('Options:');
  write('  --workspace <id>   Workspace whose active/proposed mandate is revoked (required)');
  write('  --reason <text>    Operator reason recorded on the signed receipt');
  write('  --yes              Skip the interactive confirmation (non-interactive pipelines)');
  write('  --json             Emit machine-readable JSON output');
  write('');
  write('Every successful revoke appends a signed receipt to the proof ledger');
  write(`(${defaultProofLedgerJsonlPath(process.cwd())} by default, ZAVORTH_PROOF_LEDGER_PATH overrides).`);
}

function resolveLedgerPath(): string {
  const fromEnv = String(envString('ZAVORTH_PROOF_LEDGER_PATH') || '').trim();
  return fromEnv || defaultProofLedgerJsonlPath(process.cwd());
}

function resolveOperatorId(): string {
  try {
    return os.userInfo().username || 'cli-operator';
  } catch {
    return 'cli-operator';
  }
}

export async function runMandateCli(rawArgs: string[] = [], deps: MandateCliDeps = {}): Promise<number> {
  const write = deps.io?.write ?? ((line: string) => { console.log(line); });
  const ask = deps.io?.ask ?? (async (question: string) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    try {
      return await rl.question(question);
    } finally {
      rl.close();
    }
  });
  const now = deps.now ?? (() => new Date());
  const args = rawArgs.map((a) => String(a || '').trim()).filter(Boolean);

  const subcommand = (args[0] || '').toLowerCase();
  if (hasFlag(args, '--help') || hasFlag(args, '-h') || subcommand === 'help' || (!subcommand && args.length === 0)) {
    printHelp(write);
    return 0;
  }
  if (subcommand !== 'revoke') {
    write(`Unknown mandate subcommand: ${subcommand || '(none)'}`);
    write('');
    printHelp(write);
    return 1;
  }

  const json = hasFlag(args, '--json');
  const workspaceId = readOption(args, '--workspace');
  if (!workspaceId) {
    write('Error: --workspace <id> is required.');
    if (json) {
      write(JSON.stringify({ ok: false, error: '--workspace <id> is required.' }));
    }
    return 1;
  }

  const mandateService = deps.mandateService ?? WorkspaceTaskMandateService.getInstance();
  const active = mandateService.getActiveMandate(workspaceId);
  const proposed = mandateService.getProposedMandate(workspaceId);
  if (!active && !proposed) {
    const message = `No active or proposed mandate to revoke for workspace "${workspaceId}".`;
    write(message);
    if (json) {
      write(JSON.stringify({ ok: true, revoked: false, workspaceId, message }));
    }
    return 0;
  }

  const target = active ?? proposed;
  const mandateId = target?.mandateId ?? 'unknown';

  if (!hasFlag(args, '--yes')) {
    const answer = (await ask(
      `Revoke ${active ? 'active' : 'proposed'} mandate ${mandateId} for workspace "${workspaceId}"? Type "revoke" to confirm: `,
    )).trim().toLowerCase();
    if (answer !== 'revoke') {
      const message = 'Confirmation declined; nothing was revoked.';
      write(message);
      if (json) {
        write(JSON.stringify({ ok: false, revoked: false, workspaceId, message }));
      }
      return 1;
    }
  }

  mandateService.revokeMandate(workspaceId);

  const receipt = buildSignedMandateRevocationReceipt({
    payload: {
      eventType: 'workspace_task_mandate_revoked',
      workspaceId,
      mandateId,
      taskId: target?.taskId ?? null,
      revokedAt: now().toISOString(),
      revokedBy: resolveOperatorId(),
      reason: readOption(args, '--reason'),
    },
  });
  const ledger = deps.ledger ?? new ProofLedgerService({ jsonlPath: resolveLedgerPath() });
  const { proofEvent } = appendMandateRevocationReceiptToLedger({ ledger, receipt });

  if (json) {
    write(JSON.stringify({
      ok: true,
      revoked: true,
      workspaceId,
      mandateId,
      receipt: {
        proofEventId: proofEvent.id,
        payloadDigest: receipt.payloadDigest,
        signature: receipt.signature,
        signatureSource: receipt.signatureSource,
        revokedAt: receipt.payload.revokedAt,
        revokedBy: receipt.payload.revokedBy,
      },
    }));
    return 0;
  }

  write(`Mandate ${mandateId} revoked for workspace "${workspaceId}".`);
  write(`Signed receipt recorded in the proof ledger:`);
  write(`  proof event : ${proofEvent.id}`);
  write(`  digest      : ${receipt.payloadDigest}`);
  write(`  signature   : ${receipt.signature}`);
  write(`  signed by   : ${receipt.signatureSource}`);
  return 0;
}
