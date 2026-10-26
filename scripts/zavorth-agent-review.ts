#!/usr/bin/env node

import fs from 'node:fs';
import { ZavorthAgentReviewService, type ZavorthAgentReviewTarget } from '../src/domain/execution/application/ZavorthAgentReviewService.js';
import type { GovernedReviewMode } from '../src/runtime/review/index.js';

type CliOptions = {
  json: boolean;
  requirePass: boolean;
  target: ZavorthAgentReviewTarget | null;
  objective: string | null;
  workspace: string | null;
  mode: GovernedReviewMode | null;
  baseRef: string | null;
  targetRef: string | null;
  prTarget: string | null;
  repo: string | null;
  diffFile: string | null;
  postComment: boolean;
  applyPatch: boolean;
  launchLiveAgents: boolean;
  approvalId: string | null;
  council: boolean;
  fix: boolean;
  patchFile: string | null;
};

function parseArgs(argv: string[]): CliOptions {
  return {
    json: argv.includes('--json'),
    requirePass: argv.includes('--require-pass') || argv.includes('--strict'),
    target: readTarget(argv),
    objective: readFlexibleStringFlag(argv, 'objective')
      || readFlexibleStringFlag(argv, 'request')
      || readFlexibleStringFlag(argv, 'prompt')
      || readPositionalText(argv)
      || null,
    workspace: readFlexibleStringFlag(argv, 'workspace') || readFlexibleStringFlag(argv, 'cwd'),
    mode: readMode(argv),
    baseRef: readFlexibleStringFlag(argv, 'base') || readFlexibleStringFlag(argv, 'base-ref'),
    targetRef: readFlexibleStringFlag(argv, 'head') || readFlexibleStringFlag(argv, 'target-ref'),
    prTarget: readFlexibleStringFlag(argv, 'pr') || readFlexibleStringFlag(argv, 'pull-request'),
    repo: readFlexibleStringFlag(argv, 'repo'),
    diffFile: readFlexibleStringFlag(argv, 'diff-file'),
    postComment: argv.includes('--post-comment'),
    applyPatch: argv.includes('--apply-patch'),
    launchLiveAgents: argv.includes('--launch-live-agents'),
    approvalId: readFlexibleStringFlag(argv, 'approval') || readFlexibleStringFlag(argv, 'approval-id'),
    council: argv.includes('--council') || argv.includes('--conselho'),
    fix: argv.includes('--fix'),
    patchFile: readFlexibleStringFlag(argv, 'patch-file'),
  };
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  if (argv.includes('--help') || argv.includes('-h')) {
    process.stdout.write([
      'Zavorth Agent Review',
      '',
      'Usage:',
      '  zavorth agent-review',
      '  zavorth agent-review --objective "review current auth changes" --json',
      '  zavorth agent-review --pr 42 --repo owner/repo',
      '  zavorth agent-review --diff-file review.patch --mode security-review',
      '  zavorth agent-review --council',
      '  zavorth agent-review --council',
      '  zavorth agent-review --council --fix --approval=<id> --patch-file fix.patch',
      '',
      'Safety:',
      '  Read-only by default.',
      '  PR comments, patches and live review agents require --approval=<id>.',
      '  Without approval, the command only surfaces findings, zavorthControl lanes and receipts.',
      '',
      'Council:',
      '  --council runs the reviewers declared in the reviewer registry and reconciles their findings.',
      '  --fix drives the fix loop: it hands the fix brief to you, applies the patch you pass in',
      '  --patch-file after approval, and re-reviews until the council approves or stops.',
      '',
    ].join('\n'));
    return;
  }

  const options = parseArgs(argv);
  let swarmPlane = null as import('../src/domain/execution/infrastructure/SwarmScalePlaneService.js').SwarmScalePlaneService | null;
  if (options.launchLiveAgents || options.fix) {
    const { SwarmScalePlaneService } = await import('../src/domain/execution/infrastructure/SwarmScalePlaneService.js');
    const { getRuntimeCompositionRoot } = await import('../src/domain/execution/infrastructure/agent/RuntimeCompositionRoot.ts.js');
    const llmRuntime = getRuntimeCompositionRoot('bootstrap').getLlmRuntimeService();
    swarmPlane = new SwarmScalePlaneService({
      llmRuntime,
      persistState: false,
      stateFilePath: null,
    });
  }
  const service = new ZavorthAgentReviewService({ swarmPlane });
  const diffText = options.diffFile ? fs.readFileSync(options.diffFile, 'utf8') : null;

  if (options.council && options.fix) {
    const { runCouncilFixLoop } = await import('../src/domain/execution/infrastructure/review/ReviewCouncilFixDriver.js');
    const { ReviewCouncilService } = await import('../src/domain/execution/infrastructure/review/ReviewCouncilService.js');
    const { loadReviewerRegistry } = await import('../src/domain/execution/infrastructure/review/ReviewCouncilRegistry.js');
    const loop = await runCouncilFixLoop({
      approvalId: options.approvalId,
      councilService: new ReviewCouncilService({ swarmPlane }),
      applier: () => {
        if (!options.patchFile) {
          process.stdout.write('Fix brief is in the report; write the approved patch and pass --patch-file to apply it.\n');
          return [];
        }
        const patch = fs.readFileSync(options.patchFile, 'utf8');
        return patch.trim() ? [{ filePath: options.patchFile as string, patch }] : [];
      },
      request: {
        objective: options.objective || 'Council review of the current workspace changes',
        workspace: options.workspace || process.cwd(),
        mode: options.mode,
        baseRef: options.baseRef,
        targetRef: options.targetRef,
        diffSummary: diffText || '',
        files: [],
        rawFindings: [],
        reviewers: loadReviewerRegistry(process.cwd()),
      },
    });
    process.stdout.write(options.json
      ? `${JSON.stringify(loop, null, 2)}\n`
      : `${loop.summary}\nRounds: ${loop.rounds.length} | Patches applied: ${loop.appliedPatches}\nFinal verdict: ${loop.final.verdict}\n`);
    if (options.requirePass && loop.final.verdict === 'revise') {
      process.exitCode = 1;
    }
    return;
  }

  const snapshot = await service.run({
    objective: options.objective,
    workspace: options.workspace || process.cwd(),
    target: options.target,
    mode: options.mode,
    baseRef: options.baseRef,
    targetRef: options.targetRef,
    prTarget: options.prTarget,
    repo: options.repo,
    diffText,
    postComment: options.postComment,
    applyPatch: options.applyPatch,
    launchLiveAgents: options.launchLiveAgents,
    approvalId: options.approvalId,
    council: options.council,
    userId: readFlexibleStringFlag(argv, 'user-id') || 'operator',
    sessionId: readFlexibleStringFlag(argv, 'session-id') || 'agent-review',
  });

  process.stdout.write(options.json ? `${JSON.stringify(snapshot, null, 2)}\n` : service.renderText(snapshot));

  if (options.requirePass && (snapshot.status === 'blocked' || snapshot.status === 'failed')) {
    process.exitCode = 1;
  }
}

function readMode(argv: string[]): GovernedReviewMode | null {
  const raw = readFlexibleStringFlag(argv, 'mode');
  return raw === 'code-review'
    || raw === 'security-review'
    || raw === 'policy-review'
    || raw === 'regression-review'
    ? raw
    : null;
}

function readTarget(argv: string[]): ZavorthAgentReviewTarget | null {
  const raw = readFlexibleStringFlag(argv, 'target');
  return raw === 'workspace-diff' || raw === 'github-pr' || raw === 'provided' ? raw : null;
}

function readFlexibleStringFlag(argv: string[], name: string): string | null {
  const prefix = `--${name}=`;
  const inline = argv.find((arg) => arg.startsWith(prefix));
  if (inline) return inline.slice(prefix.length);
  const index = argv.indexOf(`--${name}`);
  return index >= 0 && argv[index + 1] ? argv[index + 1] : null;
}

function readPositionalText(argv: string[]): string {
  const values: string[] = [];
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index] || '';
    if (arg.startsWith('--')) {
      if (!arg.includes('=') && argv[index + 1] && !argv[index + 1].startsWith('--')) {
        index += 1;
      }
      continue;
    }
    values.push(arg);
  }
  return values.join(' ').trim();
}

main().catch((error) => {
  console.error(`[zavorth-agent-review] ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
