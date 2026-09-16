import { formatZavorthCertificationHelp } from './ZavorthCliCertificationCommands.js';
import { runSkills as runSkillsNamespace } from './skills/ZavorthCliSkillsNamespace.js';
import { runPlugins as runPluginsNamespace } from './plugins/ZavorthCliPluginsNamespace.js';
import { runCertify } from './certify/ZavorthCliCertifyNamespace.js';
import { runSandbox } from './sandbox/ZavorthCliSandboxNamespace.js';
import { text } from './ZavorthCliSharedHelpers.js';
import {
  runBackup,
  runConfig,
  runCollection,
  runRunnableCollection,
  runDocs,
  runExecPolicy,
  runHealth,
  runHooks,
  runInfer,
  runLogs,
  runMcp,
  runMessage,
  runStatusLike,
  runHostPresence,
  runServiceCommand,
  runNodeHost,
  runNodesCommand,
  runDirectory,
  runPairing,
  runSystem,
  runUninstall,
} from './ZavorthCliLiveNamespaceRoutes.js';

import { runActions } from './live/ZavorthCliActionsNamespace.js';
import {
  runGoals,
  runTaskBoard,
  taskPlaneServiceForCli,
  goalLoopDaemonServiceForCli,
} from './live/ZavorthCliGoalsNamespace.js';
import {
  runBackground,
  runCronNamespace,
  runSwarm,
  autonomySchedulePlaneForCli,
} from './live/ZavorthCliSwarmNamespace.js';
import {
  runState,
  runMnemos,
  runSecrets,
  runXai,
  stateDbForHome,
} from './live/ZavorthCliStateAndMemoryNamespace.js';
import {
  runCapabilityAtlas,
  runDailyProduct,
  runDailySurface,
  runSatellite,
  runWebhooks,
  runQr,
  runReset,
} from './live/ZavorthCliSatelliteAndServicesNamespace.js';

export {
  runBackground,
  runTaskBoard,
  taskPlaneServiceForCli,
  goalLoopDaemonServiceForCli,
  autonomySchedulePlaneForCli,
  stateDbForHome,
};
export { normalizeRequirements, enforceRequirements } from './ZavorthCliBackupConfigNamespace.js';
export { redactCommand } from './ZavorthCliMcpNamespace.js';
export { idFromSpec, resolveNpmCommand } from './ZavorthCliCommunicationNamespace.js';

function normalizeCommandResult(value: unknown): { exitCode: number; output: string } {
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    if (typeof record.exitCode === 'number' && typeof record.output === 'string') {
      return { exitCode: record.exitCode, output: record.output };
    }
  }
  return text(JSON.stringify(value ?? null));
}

const LIVE_COMMANDS = new Set([
  'actions', 'atlas', 'autonomy', 'background', 'backup', 'board', 'certify',
  'commitments', 'config', 'cron', 'daily', 'daemon', 'deploy', 'devices', 'directory',
  'dns', 'docs', 'exec-policy', 'health', 'goals', 'hooks', 'host', 'infer',
  'logs', 'mcp', 'message', 'mnemos', 'connect', 'learn', 'tools', 'gateway',
  'node', 'nodes', 'pairing', 'plugin', 'plugins', 'proxy', 'qr', 'reset',
  'sandbox', 'satellite', 'state', 'secrets', 'sessions', 'skills', 'system',
  'swarm', 'taskboard', 'tasks', 'uninstall', 'webhooks', 'xai',
]);

export function isZavorthLiveNamespaceCommand(command: string | null | undefined): boolean {
  return LIVE_COMMANDS.has(String(command || '').trim().toLowerCase());
}

export async function runZavorthLiveNamespaceCommand(input: {
  projectRoot: string;
  command: string;
  args: string[];
}): Promise<{ exitCode: number; output: string }> {
  const command = input.command.toLowerCase();
  const args = input.args;
  if (args.includes('--help') || args.includes('-h')) {
    return text(formatZavorthCertificationHelp(command) || '');
  }

  switch (command) {
    case 'actions': return runActions(input.projectRoot, args);
    case 'atlas': return runCapabilityAtlas(input.projectRoot, args);
    case 'autonomy': return runDailyProduct(input.projectRoot, args);
    case 'background': return runBackground(input.projectRoot, args);
    case 'backup': return runBackup(input.projectRoot, args);
    case 'board': return runTaskBoard(input.projectRoot, args);
    case 'certify': return runCertify(input.projectRoot, args);
    case 'commitments': return runCollection(input.projectRoot, 'commitments', args, 'commitment');
    case 'config': return normalizeCommandResult(await runConfig(input.projectRoot, args));
    case 'cron': return runCronNamespace(input.projectRoot, args);
    case 'daily': return runDailyProduct(input.projectRoot, args);
    case 'daemon': return runServiceCommand(input.projectRoot, 'daemon', args);
    case 'deploy': {
      const { handleZavorthDeployResidentCommand } = await import('./commands/ZavorthDeployResidentCommand.js');
      let out = '';
      const writer = {
        line: (t: string) => { out += `${t}\n`; },
        error: (e: string) => { out += `${e}\n`; },
      };
      const res = await handleZavorthDeployResidentCommand({
        rawInput: `deploy ${args.join(' ')}`,
        commandName: 'deploy',
        args,
        flags: {
          command: 'deploy',
          repl: false,
          json: args.includes('--json'),
          live: false,
          userId: 'cli',
          platform: 'web',
          chatId: 'cli',
          sessionId: 'cli',
          workspaceHint: null,
          commandText: null,
          headless: false,
          approvalMode: null,
        },
        writer,
        resolveRuntime: async () => ({} as never),
      });
      return { exitCode: res.ok ? 0 : 1, output: out.trimEnd() };
    }
    case 'devices': return runCollection(input.projectRoot, 'devices', args, 'device');
    case 'directory': return runDirectory(input.projectRoot, args);
    case 'dns': return runStatusLike(input.projectRoot, command, args, ['status', 'doctor']);
    case 'docs': return runDocs(input.projectRoot, args);
    case 'exec-policy': return runExecPolicy(input.projectRoot, args);
    case 'health': return runHealth(input.projectRoot, args);
    case 'goals': return runGoals(input.projectRoot, args);
    case 'hooks': return runHooks(input.projectRoot, args);
    case 'host': return runHostPresence(input.projectRoot, args);
    case 'infer': return runInfer(input.projectRoot, args);
    case 'logs': return runLogs(input.projectRoot, args);
    case 'mcp': return runMcp(input.projectRoot, args);
    case 'message': return runMessage(input.projectRoot, args);
    case 'mnemos': return runMnemos(input.projectRoot, args);
    case 'connect': return runDailySurface(input.projectRoot, args, 'connect');
    case 'learn': return runDailySurface(input.projectRoot, args, 'learn');
    case 'tools': return runDailySurface(input.projectRoot, args, 'tools');
    case 'gateway': return runServiceCommand(input.projectRoot, 'gateway', args);
    case 'node': return runNodeHost(input.projectRoot, args);
    case 'nodes': return runNodesCommand(input.projectRoot, args);
    case 'pairing': return runPairing(input.projectRoot, args);
    case 'plugin': return runPluginsNamespace(input.projectRoot, args);
    case 'plugins': return runPluginsNamespace(input.projectRoot, args);
    case 'proxy': return runStatusLike(input.projectRoot, command, args, ['status', 'start', 'captures']);
    case 'qr': return runQr(input.projectRoot, args);
    case 'reset': return runReset(input.projectRoot, args);
    case 'sandbox': return runSandbox(input.projectRoot, args);
    case 'satellite': return runSatellite(input.projectRoot, args);
    case 'state': return runState(input.projectRoot, args);
    case 'secrets': return runSecrets(input.projectRoot, args);
    case 'sessions': return runCollection(input.projectRoot, 'sessions', args, 'session');
    case 'skills': return runSkillsNamespace(input.projectRoot, args);
    case 'system': return runSystem(input.projectRoot, args);
    case 'swarm': return runSwarm(input.projectRoot, args);
    case 'taskboard': return runTaskBoard(input.projectRoot, args);
    case 'tasks': return runRunnableCollection(input.projectRoot, 'tasks', args, 'task');
    case 'uninstall': return runUninstall(input.projectRoot, args);
    case 'webhooks': return runWebhooks(input.projectRoot, args);
    case 'xai': return runXai(input.projectRoot, args);
    default: return text(formatZavorthCertificationHelp(command) || '');
  }
}
