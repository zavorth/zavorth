import { ExternalAgentDiscoveryCoordinator, type ExternalAgentCandidate } from '../../../application/external-agents/ExternalAgentDiscoveryCoordinator.js';
import type { ZavorthCliAgentOnboardingOptions } from '../../../domain/execution/infrastructure/commands/application/contracts/CliCommandOptionContract.js';

export type { ZavorthCliAgentOnboardingOptions };

/**
 * CLI Command Handler for External Agent Onboarding:
 * - `zavorth agent add <command>`: probes and onboard candidate external agent.
 * - `zavorth agent discover`: runs auto-discovery across common tool/binary paths.
 */
export class ZavorthCliAgentOnboardingCommand {
  private readonly discoveryCoordinator: ExternalAgentDiscoveryCoordinator;

  public constructor(discoveryCoordinator?: ExternalAgentDiscoveryCoordinator) {
    this.discoveryCoordinator = discoveryCoordinator || new ExternalAgentDiscoveryCoordinator();
  }

  public async execute(
    args: string[],
    options: ZavorthCliAgentOnboardingOptions = {},
  ): Promise<{ exitCode: number; output: string }> {
    const isJson = options.json === true || args.includes('--json');
    const subCommand = args[0]?.toLowerCase();

    if (subCommand === 'add') {
      const targetCommand = args.slice(1).filter((a) => !a.startsWith('--')).join(' ').trim();
      if (!targetCommand) {
        const errorMsg = 'Error: Target agent command or executable path is required. Example: zavorth agent add "my-agent --stdio"';
        return {
          exitCode: 1,
          output: isJson ? JSON.stringify({ ok: false, error: errorMsg }, null, 2) + '\n' : errorMsg + '\n',
        };
      }

      const candidate = await this.discoveryCoordinator.discoverAgent({
        command: targetCommand,
        cwd: options.cwd || process.cwd(),
      });

      if (isJson) {
        return {
          exitCode: 0,
          output: JSON.stringify({ ok: true, candidate }, null, 2) + '\n',
        };
      }

      const lines = [
        '=== Zavorth External Agent Discovery ===',
        `Target Command   : ${candidate.command}`,
        `Candidate ID     : ${candidate.candidateId}`,
        `Confidence Score : ${candidate.confidenceScore}% (${candidate.isPromoted ? 'Promoted for Onboarding' : 'Under Review'})`,
        `Protocols Found  : ${candidate.supportedProtocols.join(', ') || 'none'}`,
        `Preferred Route  : ${candidate.preferredProtocol}`,
        `SHA-256 Fingerprint: ${candidate.fingerprintSha256.slice(0, 16)}...`,
        '',
        candidate.isPromoted
          ? 'SUCCESS: External agent meets governance confidence threshold (>=80%). Ready for supervised execution.'
          : 'WARNING: Confidence below 80%. Agent requires manual configuration before activation.',
      ];

      return {
        exitCode: 0,
        output: lines.join('\n') + '\n',
      };
    }

    if (subCommand === 'discover') {
      // Common candidate discovery probes
      const defaultTargets = ['node', 'python', 'git'];
      const candidates: ExternalAgentCandidate[] = [];

      for (const target of defaultTargets) {
        const candidate = await this.discoveryCoordinator.discoverAgent({
          command: target,
          cwd: options.cwd || process.cwd(),
        });
        candidates.push(candidate);
      }

      if (isJson) {
        return {
          exitCode: 0,
          output: JSON.stringify({ ok: true, candidates }, null, 2) + '\n',
        };
      }

      const lines = [
        '=== Zavorth Agent Environment Discovery ===',
        `Discovered ${candidates.length} runtime environments:`,
        '',
      ];

      for (const cand of candidates) {
        lines.push(`- [${cand.command}] Confidence: ${cand.confidenceScore}% | Preferred: ${cand.preferredProtocol} | Promoted: ${cand.isPromoted ? 'YES' : 'NO'}`);
      }

      return {
        exitCode: 0,
        output: lines.join('\n') + '\n',
      };
    }

    const helpMsg = [
      'Usage: zavorth agent <command> [options]',
      '',
      'Commands:',
      '  add <command>   Probe and onboard an external agent via multi-signal harness',
      '  discover        Scan local environment for compatible agent runtimes',
      '',
      'Options:',
      '  --json          Output structured JSON',
    ].join('\n');

    return {
      exitCode: 0,
      output: helpMsg + '\n',
    };
  }
}
