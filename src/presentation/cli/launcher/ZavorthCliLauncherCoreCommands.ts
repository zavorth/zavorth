#!/usr/bin/env node
/**
 * CLI builtin launcher — core command slice.
 *
 * The first slice of the builtin command launcher: version/help, workflow
 * help, the universal capability/migration/reach/power/product/proof fabrics,
 * approval presentation, risk budget, change preview, memory privacy, help
 * topics, the advanced/ops/dev recursive panels (re-dispatched through the
 * full launcher), early gateway control dispatch, friendly work tasks, memory
 * encryption, setup sections, live namespaces, consistency stubs, home,
 * chat, tui/hud/hatch/configure and instance forwarding. Returns null when no
 * command matches so the launcher chain can continue with the next slice.
 */

import {
  formatZavorthCertificationHelp,
  formatZavorthConsistencyPreparedNotice,
  isZavorthConsistencyStubCommand,
} from '../ZavorthCliCertificationCommands.js';
import {
  isZavorthLiveNamespaceCommand,
  runZavorthLiveNamespaceCommand,
} from '../ZavorthCliLiveNamespaces.js';
import { readFileSync } from 'fs';
import path from 'path';
import { runMigrationUX } from '../MigrationCli.js';
import { runCapabilitySubsystemCli as runCapabilityFabricCli } from '../CapabilitySubsystemCli.js';
import { runReachSubsystemCli as runReachFabricCli } from '../ReachSubsystemCli.js';
import { runPowerSubsystemCli as runPowerFabricCli } from '../PowerSubsystemCli.js';
import { runProductSubsystemCli as runProductFabricCli } from '../ProductSubsystemCli.js';
import { runProofLedgerCli } from '../ProofLedgerCli.js';
import { resolveCliHelpTopic } from '../ZavorthCliSurfaceHelpers.js';
import {
  runApprovalPresentationCli,
  shouldRunApprovalPresentationCli,
  normalizeApprovalPresentationArgs,
} from '../ApprovalPresentationCli.js';
import { runRiskBudgetCli } from '../RiskBudgetCli.js';
import { runChangePreviewCli } from '../ChangePreviewCli.js';
import { runMemoryPrivacyCli } from '../MemoryPrivacyCli.js';
import {
  printBuiltinHelp,
  printCliPanel,
  projectRoot,
} from '../ZavorthCliCommandRuntime.js';
import { runDynamicWorkflows, runInstanceCommand, runUnifiedOnboarding } from '../ZavorthCliRuntimeCommands.js';
import {
  runZavorthFriendlyWorkCommand,
  runZavorthTasksCommand,
  runPremiumSetupStudio,
  runPromotedScript,
  runZavorthHomeCommand,
  runPremiumHome,
  runPremiumHud,
  resolveDailyHudArgs,
  runPremiumHatch,
  runGitWorkflowCommand,
  runPremiumApprovalDiff,
} from '../ZavorthCliSystemCommands.js';
import {
  runConversationalSetup,
  runPersistentApprovals,
} from '../ZavorthCliExperienceCommands.js';
import { runProjectConstitutionCommand } from '../constitution/ZavorthCliConstitutionNamespace.js';
import { runDiskMutationGateCommand } from '../disk/ZavorthCliDiskMutationNamespace.js';

export type ZavorthCliLauncherRecursion = (rawArgs: string[]) => Promise<number | null>;

export async function runZavorthCliLauncherCoreCommands(
  command: string,
  restArgs: string[],
  recurse: ZavorthCliLauncherRecursion,
): Promise<number | null> {
  if (command === '--version' || command === '-v' || command === 'version') {
    process.stdout.write(`Zavorth ${readPackageVersion()}\n`);
    return 0;
  }

  if (command === '--help' || command === '-h' || command === 'help') {
    if (restArgs.includes('--json')) {
      return null;
    }
    return printBuiltinHelp(restArgs[0]);
  }

  if (command === 'workflows' && (restArgs.includes('--help') || restArgs.includes('-h'))) {
    return runDynamicWorkflows(['--help']);
  }

  // Universal Capability Fabric — absorb capabilities + import workspaces
  if (
    command === 'absorb'
    || command === 'capability-absorb'
    || command === 'capabilities-absorb'
    || command === 'fetch-capability'
    || command === 'import-workspace'
    || command === 'workspace-import'
    || command === 'universal-import'
  ) {
    return runCapabilityFabricCli(restArgs);
  }

  if (
    command === 'migrate'
    || command === 'workspace-migrate'
    || command === 'import-agent-home'
  ) {
    return runMigrationUX(restArgs);
  }

  if (
    command === 'reach'
    || command === 'reach-fabric'
    || command === 'channel-tiers'
    || command === 'node-mesh'
  ) {
    return runReachFabricCli(restArgs);
  }

  if (
    command === 'power'
    || command === 'power-fabric'
    || command === 'trusted-operator'
    || command === 'elastic-backends'
  ) {
    return runPowerFabricCli(restArgs);
  }

  if (
    command === 'product'
    || command === 'product-fabric'
    || command === 'productize'
    || command === 'daily-product'
  ) {
    return runProductFabricCli(restArgs);
  }

  if (
    command === 'proof'
    || command === 'proof-ledger'
    || command === 'trust-loop'
  ) {
    return runProofLedgerCli(restArgs);
  }

  // Trust Loop approval presentation facade (does not replace premium approve flow).
  if (
    command === 'approval-presentation'
    || command === 'approval-os'
    || shouldRunApprovalPresentationCli(command, restArgs)
  ) {
    const args = command === 'approval-presentation' || command === 'approval-os'
      ? restArgs
      : normalizeApprovalPresentationArgs(restArgs);
    return runApprovalPresentationCli(args);
  }

  // Trust Loop Risk Budget (compose autonomy/trusted-operator; do not replace them).
  if (command === 'risk-budget' || command === 'riskbudget') {
    return runRiskBudgetCli(restArgs);
  }
  if (command === 'budget' && String(restArgs[0] || '').trim().toLowerCase() !== 'runtime') {
    return runRiskBudgetCli(restArgs);
  }

  // Trust Loop change preview / counterfactual product face.
  if (
    command === 'change-preview'
    || command === 'preview-change'
    || command === 'what-changes'
  ) {
    return runChangePreviewCli(restArgs);
  }

  // Memory Privacy OS (Mnemos product narrative — does not replace dream/forget engine).
  if (
    command === 'memory-privacy'
    || command === 'memory-privacy-os'
    || command === 'privacy-memory'
  ) {
    return runMemoryPrivacyCli(restArgs);
  }

  const helpTopic = resolveCliHelpTopic(command);
  if (helpTopic !== 'root' && (restArgs.includes('--help') || restArgs.includes('-h'))) {
    return printBuiltinHelp(command);
  }

  if (command === 'advanced') {
    if (restArgs.length === 0 || restArgs.includes('--help') || restArgs.includes('-h')) {
      return printBuiltinHelp('advanced');
    }
    return recurse(restArgs);
  }

  if (command === 'ops') {
    if (restArgs.length === 0 || restArgs.includes('--help') || restArgs.includes('-h')) {
      return printBuiltinHelp('ops');
    }
    return recurse(restArgs);
  }

  if (command === 'dev') {
    if (restArgs.length === 0 || restArgs.includes('--help') || restArgs.includes('-h')) {
      return printCliPanel('Zavorth dev', [
        'Usage: zavorth dev [command]',
        '',
        'Developer and local QA helpers for maintainers.',
        '',
        'Commands:',
        '  test              Run the default CLI/runtime checks',
        '  test cli          Run CLI checks',
        '  test runtime      Run TypeScript runtime checks',
        '  build             Build the local package',
        '  install           Install local dependencies',
        '',
        'Examples:',
        '  zavorth dev test',
        '  zavorth dev build',
      ], 'info');
    }
    return recurse(restArgs);
  }

  if (command === 'gateway') {
    const gatewayControlSubcommand = String(restArgs[0] || 'status').trim().toLowerCase();
    if ([
      'status',
      'providers',
      'models',
      'combos',
      'combo',
      'cache',
      'rate-limits',
      'rate-limit',
      'ratelimits',
      'doctor',
    ].includes(gatewayControlSubcommand)) {
      const { runZavorthCli } = await import('../ZavorthCli.js');
      return runZavorthCli(['gateway', ...restArgs]);
    }
  }

  if (['todo', 'later', 'work', 'done', 'retry', 'cancel'].includes(command)) {
    return runZavorthFriendlyWorkCommand(command as 'todo' | 'later' | 'work' | 'done' | 'retry' | 'cancel', restArgs);
  }

  if (command === 'tasks' || command === 'task') {
    return runZavorthTasksCommand(restArgs);
  }

  if (command === 'memory' && ['encryption', 'encrypt', 'privacy', 'status', 'migrate', 'migration', 'preview', 'plan', 'apply', 'enable', 'rollback', 'restore'].includes(String(restArgs[0] || 'status').trim().toLowerCase())) {
    const { runZavorthMemoryEncryptionCommand } = await import('../ZavorthMemoryEncryptionCommand.js');
    const memoryArgs = ['encryption', 'encrypt', 'privacy'].includes(String(restArgs[0] || '').trim().toLowerCase())
      ? restArgs.slice(1)
      : restArgs;
    return runZavorthMemoryEncryptionCommand(memoryArgs);
  }

  if (command === 'setup' || command === 'init') {
    if (restArgs.includes('--help') || restArgs.includes('-h')) {
      return printBuiltinHelp('onboard');
    }
    const firstArg = String(restArgs[0] || '').trim().toLowerCase();
    if (firstArg === 'legacy') {
      return runPromotedScript('setup-v3', restArgs.slice(1));
    }
    const sections = ['provider', 'channels', 'skills', 'memory', 'agent', 'hooks', 'search', 'gateway'];
    if (sections.includes(firstArg)) {
      return runPremiumSetupStudio(['--section', firstArg, ...restArgs.slice(1)]);
    }
    return runPremiumSetupStudio(restArgs);
  }

  if (isZavorthLiveNamespaceCommand(command)) {
    const result = await runZavorthLiveNamespaceCommand({ projectRoot, command, args: restArgs });
    process.stdout.write(result.output);
    return result.exitCode;
  }

  if (isZavorthConsistencyStubCommand(command)) {
    const help = formatZavorthCertificationHelp(command);
    if (restArgs.length === 0 || restArgs.includes('--help') || restArgs.includes('-h')) {
      process.stdout.write(help || '');
      return 0;
    }
    const notice = formatZavorthConsistencyPreparedNotice(command, restArgs);
    process.stdout.write(notice || help || '');
    return 0;
  }

  if (command === 'home') {
    const homeSubcommand = String(restArgs[0] || '').trim().toLowerCase();
    if (['status', 'doctor', 'migrate', 'switch'].includes(homeSubcommand) || restArgs.includes('--home') || restArgs.some((arg) => arg.startsWith('--home='))) {
      return runZavorthHomeCommand(restArgs);
    }
    return runPremiumHome(restArgs);
  }

  if (command === 'chat' || command === 'session' || command === 'ask') {
    const { runZavorthCli } = await import('../ZavorthCli.js');
    return runZavorthCli(restArgs);
  }

  if (command === 'tui') {
    return runPremiumHud(['runtime', ...restArgs]);
  }

  if (command === 'hud' || command === 'cockpit') {
    return runPremiumHud(resolveDailyHudArgs(restArgs));
  }

  if (command === 'hatch') {
    return runPremiumHatch(restArgs);
  }

  if (command === 'configure') {
    return runPremiumSetupStudio(restArgs);
  }

  if (command === 'constitution' || command === 'project-constitution') {
    return runProjectConstitutionCommand(restArgs);
  }

  if (command === 'disk' || command === 'disk-gate' || command === 'mutation-gate') {
    return runDiskMutationGateCommand(restArgs);
  }

  if (command === 'git-status') {
    return runGitWorkflowCommand('status', restArgs);
  }

  if (command === 'branch') {
    return runGitWorkflowCommand('branch', restArgs);
  }

  if (command === 'commit') {
    return runGitWorkflowCommand('commit', restArgs);
  }

  if (command === 'pr' || command === 'pull-request') {
    return runGitWorkflowCommand('pr', restArgs);
  }

  if (command === 'approve' || command === 'approval' || command === 'approvals') {
    if (restArgs.includes('--help') || restArgs.includes('-h')) {
      return printCliPanel('Zavorth approvals', [
        'Usage: zavorth approve [options] [approvalId]',
        '',
        'Review and decide governed actions. Approval never applies host changes by itself.',
        '',
        'Options:',
        '  -h, --help       Display help for command',
        '  --json           Output JSON when supported',
        '  --yes            Confirm the approval/rejection action',
        '',
        'Commands:',
        '  list             Show pending approvals',
        '  approve          Approve a plan only',
        '  reject           Reject a plan',
        '  diff             Inspect associated sandbox diff',
        '',
        'Examples:',
        '  zavorth approve',
        '    Show pending approvals.',
        '  zavorth approve <id> --yes',
        '    Approve a plan only; host application still follows policy.',
        '  zavorth diff <id>',
        '    Inspect the diff before deciding.',
        '',
        'Docs: zavorth help reference',
      ], 'warning');
    }
    const firstApprovalArg = String(restArgs[0] || '').trim().toLowerCase();
    if (command === 'approvals' && ['always', 'auto', 'policy', 'permito-sempre', 'break-glass'].includes(firstApprovalArg)) {
      return runPersistentApprovals(restArgs.slice(1));
    }
    return runPremiumApprovalDiff('approvals', restArgs);
  }

  if (command === 'diff' || command === 'diffs') {
    if (restArgs.includes('--help') || restArgs.includes('-h')) {
      return printCliPanel('Zavorth diff', [
        'Usage: zavorth diff [approvalId]',
        '',
        'Inspect sandbox changes before approving sensitive work.',
        '',
        'Examples:',
        '  zavorth diff',
        '    Show available governed diff previews.',
        '  zavorth diff <id>',
        '    Inspect one pending plan before deciding.',
        '  zavorth approve <id> --yes',
        '    Approve the plan after review.',
      ], 'info');
    }
    return runPremiumApprovalDiff('diff', restArgs);
  }

  if (command === 'onboard' || command === 'onboarding') {
    if (restArgs.includes('--help') || restArgs.includes('-h')) {
      return printBuiltinHelp('onboard');
    }
    if (['conversation', 'conversational', 'calibrate', 'profile'].includes(String(restArgs[0] || '').trim().toLowerCase())) {
      return runConversationalSetup(restArgs.slice(1));
    }
    if (['journey', 'legacy', 'overview', 'doctor', 'templates', 'first-mission'].includes(String(restArgs[0] || '').trim().toLowerCase())) {
      const forwarded = String(restArgs[0] || '').trim().toLowerCase() === 'journey'
        ? restArgs.slice(1)
        : restArgs;
      return runUnifiedOnboarding(forwarded);
    }
    if (['apply', 'run', 'setup'].includes(String(restArgs[0] || '').trim().toLowerCase())) {
      return runPremiumSetupStudio(restArgs.slice(1));
    }
    return runPremiumSetupStudio(restArgs);
  }

  if (command === 'instance') {
    return runInstanceCommand(restArgs);
  }

  if (command === 'v2') {
    const sub = String(restArgs[0] || '').trim().toLowerCase();
    if (sub === 'search' || sub === 'worktree' || sub === 'wt') {
      return runZavorthCliLauncherCoreCommands(sub, restArgs.slice(1));
    }
    return printCliPanel('Zavorth CLI v2', [
      'Usage: zavorth v2 <search|worktree> [args]',
      '',
      'Subcommands:',
      '  search <query>                        Search persisted sessions (FTS5)',
      '  worktree <list|create|diff|merge|remove> [id]  Manage isolated git worktrees',
    ], 'info');
  }

  if (command === 'search') {
    const query = restArgs.filter((arg) => !arg.startsWith('-')).join(' ').trim();
    if (!query || restArgs.includes('--help') || restArgs.includes('-h')) {
      return printCliPanel('Zavorth search', [
        'Usage: zavorth search <query>',
        '',
        'Search persisted sessions using FTS5 session recall.',
      ], 'info');
    }
    const { ZavorthSessionRecallService } = await import('../../../domain/sessions/application/ZavorthSessionRecallService.js');
    const recallService = new ZavorthSessionRecallService({
      storePath: path.join(projectRoot, 'data', 'session-recall.json'),
      stateDbPath: path.join(projectRoot, 'data', 'zavorth-operational-state.sqlite'),
    });
    const result = recallService.recall({ query, limit: 10 });
    const lines = result.sessions.length === 0
      ? [`No sessions matched "${query}".`]
      : result.sessions.map((s) => `${s.id}  |  ${s.title}  (${s.updatedAt})`);
    return printCliPanel(`Session search: ${query}`, lines, 'info');
  }

  if (command === 'worktree' || command === 'wt') {
    const action = String(restArgs[0] || 'list').trim().toLowerCase();
    const targetId = String(restArgs[1] || '').trim();
    const { GitWorktreeManager } = await import('../../../domain/execution/agents/worktree/GitWorktreeManager.js');
    const manager = new GitWorktreeManager({ repoRoot: projectRoot });

    if (action === 'list') {
      const active = manager.listActiveWorktrees();
      const lines = active.length === 0
        ? ['No active Zavorth worktrees.']
        : active.map((wt) => `${wt.id}  [${wt.branchName}]  ->  ${wt.worktreePath}`);
      return printCliPanel('Zavorth worktrees', lines, 'info');
    }
    if (action === 'create') {
      const id = targetId || `wt-${Date.now().toString(36)}`;
      const info = await manager.createWorktree(id);
      return printCliPanel('Worktree created', [
        `id: ${info.id}`,
        `branch: ${info.branchName}`,
        `path: ${info.worktreePath}`,
      ], 'success');
    }
    if (action === 'diff' && targetId) {
      const diff = await manager.getWorktreeDiff(targetId);
      return printCliPanel(`Worktree diff (${targetId})`, diff ? diff.split('\n').slice(0, 80) : ['No changes.'], 'info');
    }
    if (action === 'merge' && targetId) {
      const target = manager.listActiveWorktrees().find((wt) => wt.id === targetId);
      if (!target) {
        return printCliPanel('Worktree not found', [`id: ${targetId}`], 'warning');
      }
      const { execFileSync } = await import('node:child_process');
      try {
        const mergeOutput = execFileSync('git', ['merge', '--no-ff', target.branchName], {
          cwd: projectRoot,
          encoding: 'utf8',
          windowsHide: true,
        });
        return printCliPanel(`Worktree merged (${targetId})`, [
          `branch: ${target.branchName}`,
          mergeOutput.trim() || 'Merge completed.',
        ], 'success');
      } catch (error: unknown) {
        const msg = error instanceof Error ? error.message : String(error);
        return printCliPanel(`Worktree merge failed (${targetId})`, [msg], 'error');
      }
    }
    if ((action === 'remove' || action === 'rm' || action === 'delete') && targetId) {
      const removed = await manager.cleanupWorktree(targetId);
      return printCliPanel(
        removed ? 'Worktree removed' : 'Worktree not found',
        [`id: ${targetId}`],
        removed ? 'success' : 'warning',
      );
    }
    return printCliPanel('Zavorth worktree', [
      'Usage: zavorth worktree <list|create|diff|merge|remove> [id]',
    ], 'info');
  }

  return null;
}

function readPackageVersion(): string {
  try {
    const parsed = JSON.parse(readFileSync(path.join(projectRoot, 'package.json'), 'utf8')) as { version?: string };
    return String(parsed.version || 'local');
  } catch {
    return 'local';
  }
}
