import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { ZavorthForgeTool } from '../../../domain/ecosystem/tools/ZavorthForgeTool.js';
import {
  AgentCommunicationsHub,
  JsonFileAgentIdentityStore,
} from '../../../domain/agent-communications/index.js';
import { ZavorthSessionRecallService } from '../../../domain/sessions/application/ZavorthSessionRecallService.js';
import { GitWorktreeManager } from '../../../domain/execution/agents/worktree/GitWorktreeManager.js';
import { renderCliCommandPalette, renderCliHudBar } from './CliHudAndPaletteRenderer.js';
import { renderTerminalDiff } from './TerminalDiffRenderer.js';

function readGitBranch(cwd: string): string | undefined {
  try {
    return execFileSync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return undefined;
  }
}

function readFlagValue(args: readonly string[], flag: string): string | undefined {
  const idx = args.indexOf(flag);
  if (idx < 0 || idx + 1 >= args.length) return undefined;
  return args[idx + 1]?.trim();
}

/** Dispatches workspace-level CLI commands (palette, hud, diff, forge, comms, search, worktree). */
export async function runWorkspaceCliCommand(
  command: string,
  restArgs: readonly string[],
): Promise<number> {
  const cwd = process.cwd();

  if (command === 'palette') {
    const query = restArgs.join(' ');
    process.stdout.write(`${renderCliCommandPalette(query)}\n`);
    return 0;
  }

  if (command === 'hud') {
    const branch = readGitBranch(cwd);
    const modelFlagIndex = restArgs.indexOf('--model');
    const explicitModel =
      modelFlagIndex >= 0 && restArgs[modelFlagIndex + 1]
        ? restArgs[modelFlagIndex + 1]
        : 'local-default';
    const hud = renderCliHudBar({
      model: explicitModel,
      branch,
      mode: 'workspace',
      contextUsagePercent: 0,
    });
    process.stdout.write(`${hud}\n`);
    return 0;
  }

  if (command === 'diff') {
    try {
      const rawDiff = execFileSync('git', ['diff'], {
        cwd,
        encoding: 'utf8',
        maxBuffer: 4 * 1024 * 1024,
      });
      const rendered = renderTerminalDiff(rawDiff);
      process.stdout.write(`${rendered || 'Working tree has no unstaged diff.'}\n`);
      return 0;
    } catch (error) {
      process.stderr.write(`Failed to read git diff: ${error instanceof Error ? error.message : String(error)}\n`);
      return 1;
    }
  }

  if (command === 'forge') {
    const sub = (restArgs[0] || 'inspect').trim().toLowerCase();
    const tool = new ZavorthForgeTool({ projectRoot: cwd });
    const output = await tool.execute({ action: sub === 'history' ? 'history' : 'inspect' });
    process.stdout.write(`${output}\n`);
    return 0;
  }

  if (command === 'comms') {
    const storePath = path.join(cwd, '.zavorth', 'agent-communications.json');
    const hub = new AgentCommunicationsHub(new JsonFileAgentIdentityStore(storePath));
    const sub = (restArgs[0] || 'list').trim().toLowerCase();

    if (sub === 'assign') {
      const agentId = restArgs[1]?.trim() || '*';
      const emailAddr = readFlagValue(restArgs, '--email');
      const phoneNum = readFlagValue(restArgs, '--phone');
      const label = readFlagValue(restArgs, '--label') || agentId;
      const result = hub.assignIdentity({
        agentId,
        label,
        ...(emailAddr
          ? {
              email: {
                address: emailAddr,
                providerAdapterId: 'webhook-email',
                inboundEnabled: true,
                outboundEnabled: true,
                approvalPolicy: 'confirm-outbound' as const,
              },
            }
          : {}),
        ...(phoneNum
          ? {
              phone: {
                e164Number: phoneNum,
                providerAdapterId: 'webhook-telephony',
                smsEnabled: true,
                voiceEnabled: true,
                approvalPolicy: 'confirm-outbound' as const,
              },
            }
          : {}),
      });
      process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
      return result.ok ? 0 : 1;
    }

    process.stdout.write(`${JSON.stringify({ ok: true, identities: hub.listIdentities() }, null, 2)}\n`);
    return 0;
  }

  if (command === 'search') {
    const asJson = restArgs.includes('--json');
    const rawLimit = readFlagValue(restArgs, '--limit');
    const limit = rawLimit ? Math.max(1, Math.min(50, Number.parseInt(rawLimit, 10) || 10)) : 10;
    const queryTokens: string[] = [];
    for (let i = 0; i < restArgs.length; i += 1) {
      const token = restArgs[i];
      if (token === '--json') continue;
      if (token === '--limit') {
        i += 1;
        continue;
      }
      queryTokens.push(token);
    }
    const query = queryTokens.join(' ').trim();
    const recallService = new ZavorthSessionRecallService({
      storePath: path.join(cwd, 'data', 'runtime', 'session-recall.json'),
      stateDbPath: path.join(cwd, 'data', 'zavorth.db'),
    });
    const snapshot = recallService.recall({ query, limit });
    if (asJson) {
      process.stdout.write(`${JSON.stringify(snapshot, null, 2)}\n`);
      return 0;
    }
    if (snapshot.hits.length === 0) {
      process.stdout.write(
        query
          ? `No matching sessions found for "${query}".\n`
          : 'No indexed sessions found in local store.\n',
      );
      return 0;
    }
    for (const hit of snapshot.hits) {
      const snippet = hit.snippet.replace(/\s+/g, ' ').slice(0, 140);
      process.stdout.write(`[${hit.sessionId}] ${hit.title} (${hit.updatedAt})\n  ${snippet}\n`);
    }
    return 0;
  }

  if (command === 'worktree') {
    const sub = (restArgs[0] || 'list').trim().toLowerCase();
    const asJson = restArgs.includes('--json');
    const manager = new GitWorktreeManager(cwd);

    if (sub === 'list') {
      try {
        const raw = execFileSync('git', ['worktree', 'list', '--porcelain'], {
          cwd,
          encoding: 'utf8',
          stdio: ['ignore', 'pipe', 'pipe'],
        });
        const entries = raw
          .trim()
          .split(/\r?\n\r?\n/)
          .filter(Boolean)
          .map((block) => {
            const lines = block.split(/\r?\n/);
            const wtPath = lines.find((l) => l.startsWith('worktree '))?.slice('worktree '.length).trim() ?? '';
            const branch = lines.find((l) => l.startsWith('branch '))?.slice('branch '.length).replace('refs/heads/', '').trim() ?? 'detached';
            const head = lines.find((l) => l.startsWith('HEAD '))?.slice('HEAD '.length).trim().slice(0, 8) ?? '';
            return { path: wtPath, branch, head };
          });
        if (asJson) {
          process.stdout.write(`${JSON.stringify({ ok: true, worktrees: entries }, null, 2)}\n`);
        } else {
          for (const entry of entries) {
            process.stdout.write(`${entry.branch} (${entry.head})  ${entry.path}\n`);
          }
        }
        return 0;
      } catch (error) {
        process.stderr.write(`Failed to list git worktrees: ${error instanceof Error ? error.message : String(error)}\n`);
        return 1;
      }
    }

    if (sub === 'create') {
      const slug = restArgs[1]?.trim();
      if (!slug || slug.startsWith('--')) {
        process.stderr.write('Usage: zavorth worktree create <name> [--base <branch>]\n');
        return 1;
      }
      const baseBranch = readFlagValue(restArgs, '--base');
      try {
        const info = await manager.createWorktree(slug, baseBranch);
        process.stdout.write(
          asJson
            ? `${JSON.stringify({ ok: true, worktree: info }, null, 2)}\n`
            : `Created worktree "${info.branch}" at ${info.path}\n`,
        );
        return 0;
      } catch (error) {
        process.stderr.write(`Failed to create worktree: ${error instanceof Error ? error.message : String(error)}\n`);
        return 1;
      }
    }

    if (sub === 'remove' || sub === 'delete') {
      const target = restArgs[1]?.trim();
      if (!target || target.startsWith('--')) {
        process.stderr.write('Usage: zavorth worktree remove <path-or-name>\n');
        return 1;
      }
      try {
        execFileSync('git', ['worktree', 'remove', '--force', target], {
          cwd,
          encoding: 'utf8',
          stdio: ['ignore', 'pipe', 'pipe'],
        });
        process.stdout.write(
          asJson
            ? `${JSON.stringify({ ok: true, removed: target }, null, 2)}\n`
            : `Removed worktree ${target}\n`,
        );
        return 0;
      } catch (error) {
        process.stderr.write(`Failed to remove worktree: ${error instanceof Error ? error.message : String(error)}\n`);
        return 1;
      }
    }

    process.stderr.write(`Unknown worktree action "${sub}". Expected: list | create | remove\n`);
    return 1;
  }

  return 1;
}
