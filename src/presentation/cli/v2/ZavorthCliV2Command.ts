import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { ZavorthForgeTool } from '../../../domain/ecosystem/tools/ZavorthForgeTool.js';
import {
  AgentCommunicationsHub,
  JsonFileAgentIdentityStore,
} from '../../../domain/agent-communications/index.js';
import { renderCliCommandPalette, renderCliHudBar } from './ZavorthCliHudAndPalette.js';
import { renderTerminalDiff } from './ZavorthCliDiffRenderer.js';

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

/** Real CLI command entrypoint connecting Frentes A, B, C, and D to `zavorth`. */
export async function runZavorthV2Command(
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
      mode: 'cli-v2',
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

  return 1;
}
