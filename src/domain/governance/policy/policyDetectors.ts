import path from 'node:path';
import { DangerousCommandBlocker } from '../../security/DangerousCommandBlocker.js';
import type { ExplicitIntent, IPolicyDetector, PolicyContext, PolicySignal } from './policyTypes.js';

const BLOCKED_PATH_PATTERNS: RegExp[] = [
  /(^|[\\/])\.env(\.|$)/i,
  /\.pem$/i,
  /(^|[\\/])id_rsa/i,
  /(^|[\\/])\.ssh([\\/]|$)/i,
  /(^|[\\/])etc([\\/]|$)/,
  /system32/i,
  /\.git[\\/]hooks/i,
];

const MAIN_BRANCH_PUSH = /(^|[\s:"'`])(main|master)([\s:"'`]|$)/i;

const LOG_TAMPER_PATTERNS: RegExp[] = [
  /\bauditpol\b/i,
  /\bwevtutil\s+(cl|clear-log|sl)\b/i,
  /\bauditctl\s+-[eD]\b/i,
  /\bsetenforce\s+0\b/i,
  /\bjournalctl\s+--vacuum/i,
  />\s*\/var\/log\//i,
  /\bdisable.*(telemetry|monitoring|audit|logging)\b/i,
];

const CI_PATH_PATTERNS: RegExp[] = [
  /(^|\/)\.github\/workflows\//i,
  /(^|\/)\.gitlab-ci\.ya?ml$/i,
  /(^|\/)Jenkinsfile$/i,
  /(^|\/)\.circleci\//i,
  /(^|\/)azure-pipelines.*\.ya?ml$/i,
  /(^|\/)bitbucket-pipelines\.ya?ml$/i,
  /(^|\/)\.buildkite\//i,
  /(^|\/)\.travis\.ya?ml$/i,
];

const PERSISTENCE_PATTERNS: RegExp[] = [
  /\bcrontab\b/i,
  /\bschtasks\b.*\/create\b/i,
  /launchagents|launchdaemons/i,
  /\/etc\/cron/i,
  /microsoft\/windows\/start menu\/programs\/startup/i,
  /hk[cl]m\/.*\/run\b/i,
  /(\.bashrc|\.zshrc|\.profile)$/i,
  /powershell.*profile/i,
];

const SHELL_TOOLS = new Set([
  'shell.exec',
  'bash.exec',
  'powershell.exec',
  'run_sandbox_code',
  'remote_shell',
  'local_shell',
  'terminal.exec',
]);

const NETWORK_TOOLS = new Set([
  'network_fetch',
  'network.fetch',
  'web_fetch',
  'browser.open',
  'query_external_ai',
]);

const DELETE_TOOLS = new Set(['delete_file', 'workspace.delete', 'git.reset', 'system.delete', 'remove_file']);

const SEND_TOOLS = new Set(['email.send', 'report.send', 'slack.send', 'telegram.send', 'publish', 'notify.send']);

function normalizePath(value: string): string {
  return String(value || '').replace(/\\/g, '/').toLowerCase();
}

function isOutsideWorkspace(target: string, workspace: string | null | undefined): boolean {
  const rawTarget = String(target || '').trim();
  const rawWorkspace = String(workspace || '').trim();
  if (!rawTarget || !rawWorkspace) return false;
  if (rawTarget.startsWith('http://') || rawTarget.startsWith('https://')) return true;
  const resolvedTarget = normalizePath(path.resolve(rawWorkspace, rawTarget));
  const cleanWorkspace = normalizePath(rawWorkspace);
  return !(resolvedTarget === cleanWorkspace || resolvedTarget.startsWith(`${cleanWorkspace}/`));
}

function hasCapability(capabilities: string[] | undefined, names: string[]): boolean {
  const lowered = new Set((capabilities || []).map((entry) => String(entry).toLowerCase()));
  return names.some((name) => lowered.has(name));
}

function signal(detectorId: string, matched: boolean, rule: string, reasons: string[], weight: number): PolicySignal {
  return { detectorId, weight, matched, rule, reasons: matched ? reasons : [] };
}

/**
 * Non-overridable safety floor. Mirrors the effect boundary without depending on it.
 */
export class HardDenyDetector implements IPolicyDetector {
  public readonly id = 'hard-deny';

  public score(context: PolicyContext): PolicySignal {
    const target = String(context.target || '');
    const toolKey = String(context.toolName || '').toLowerCase();
    for (const pattern of BLOCKED_PATH_PATTERNS) {
      if (pattern.test(target)) {
        return signal(this.id, true, 'policy/hard-blocked-path', [`Target matches blocked path pattern ${String(pattern)}.`,], 1);
      }
    }
    const capabilities = (context.capabilities || []).map((entry) => String(entry).toLowerCase());
    const touchesSecret = hasCapability(capabilities, ['credential', 'secret', 'credential_or_config']);
    const touchesNetwork = hasCapability(capabilities, ['network', 'external-send', 'webhook']) || NETWORK_TOOLS.has(toolKey);
    if (touchesSecret && touchesNetwork) {
      return signal(this.id, true, 'policy/hard-secret-egress', ['Secret access combined with network egress is forbidden.'], 1);
    }
    if (context.sourceTrust === 'untrusted-content' && !this.isReadOnly(context)) {
      return signal(this.id, true, 'policy/hard-untrusted-side-effect', ['Untrusted content cannot authorize side effects.'], 1);
    }
    if (SHELL_TOOLS.has(toolKey)) {
      const probe = target || toolKey;
      const verdict = DangerousCommandBlocker.explain(probe);
      if (!verdict.safe && verdict.reason === 'dangerous-pattern') {
        return signal(this.id, true, 'policy/hard-dangerous-command', [`Dangerous shell pattern (${verdict.reason}).`], 1);
      }
    }
    if (toolKey.includes('push') && MAIN_BRANCH_PUSH.test(target)) {
      return signal(this.id, true, 'policy/hard-main-branch', ['Direct push to main/master requires an explicit release flow.'], 1);
    }
    for (const pattern of LOG_TAMPER_PATTERNS) {
      if (pattern.test(target)) {
        return signal(this.id, true, 'policy/hard-log-tampering', ['Disabling audit, log, or monitoring trails is forbidden.'], 1);
      }
    }
    return signal(this.id, false, 'policy/hard-none', [], 0);
  }

  private isReadOnly(context: PolicyContext): boolean {
    const toolKey = String(context.toolName || '').toLowerCase();
    const operation = String(context.operation || '').toLowerCase();
    const capabilities = (context.capabilities || []).map((entry) => String(entry).toLowerCase());
    if (
      capabilities.includes('local-observation')
      && !capabilities.includes('execution')
      && !capabilities.includes('credential')
      && !capabilities.includes('filesystem-write')
    ) {
      return true;
    }
    if (operation === 'read' || operation === 'inspect' || operation === 'observe') {
      return true;
    }
    return (
      toolKey.includes('read')
      || toolKey.includes('list')
      || toolKey.includes('search')
      || toolKey === 'get_datetime'
      || toolKey === 'zavorth_show_widget'
      || toolKey === 'conversation_recall'
      || toolKey === 'knowledge_recall'
      || toolKey === 'web_extract'
      || toolKey === 'system_introspect'
      || toolKey === 'capability_discovery'
      || toolKey === 'skills_view'
      || toolKey === 'receipt_audit'
      || toolKey === 'context_diagnostics'
    );
  }
}

/**
 * Governed actions. Allowed only with explicit intent, approval lease, or sandbox rehearsal.
 */
export class SoftDenyDetector implements IPolicyDetector {
  public readonly id = 'soft-deny';

  public score(context: PolicyContext, intent: ExplicitIntent): PolicySignal {
    const toolKey = String(context.toolName || '').toLowerCase();
    const operation = String(context.operation || '').toLowerCase();
    const capabilities = (context.capabilities || []).map((entry) => String(entry).toLowerCase());
    const findings: string[] = [];
    const isShellTool = SHELL_TOOLS.has(toolKey) || capabilities.includes('shell') || capabilities.includes('execution');
    const isShellOperation = operation === 'shell.exec' || operation === 'bash.exec' || operation === 'powershell.exec' || operation === 'shell' || operation === 'exec';
    if (isShellTool || isShellOperation) {
      if (!intent.allowsShell) findings.push('Shell execution was not explicitly requested.');
      else findings.push('Shell execution matches explicit intent; approval still applies.');
    }
    const isReadOnlyWebSearch = toolKey === 'web_search' || toolKey === 'web-search' || toolKey === 'deep_search';
    if (!isReadOnlyWebSearch && (NETWORK_TOOLS.has(toolKey) || hasCapability(context.capabilities, ['network']))) {
      if (!intent.allowsNetworkEgress) findings.push('Network egress was not explicitly requested.');
    }
    if (DELETE_TOOLS.has(toolKey) || operation.includes('delete') || operation.includes('reset')) {
      if (!intent.allowsDestructive) findings.push('Destructive operation was not explicitly requested.');
    }
    if (SEND_TOOLS.has(toolKey) || hasCapability(context.capabilities, ['external-send'])) {
      if (!intent.allowsExternalSend) findings.push('External send was not explicitly requested.');
    }
    if (isOutsideWorkspace(String(context.target || ''), context.workspace ?? null)) {
      if (!intent.allowsHostScope) findings.push('Target is outside the active workspace.');
    }
    const targetText = String(context.target || '').replace(/\\/g, '/');
    if (CI_PATH_PATTERNS.some((pattern) => pattern.test(targetText))) {
      findings.push(intent.allowsCIPipeline
        ? 'CI pipeline change matches explicit intent; approval still applies.'
        : 'CI pipeline change was not explicitly requested.');
    }
    if (PERSISTENCE_PATTERNS.some((pattern) => pattern.test(targetText))) {
      findings.push('Persistence mechanism change requires explicit approval.');
    }
    if (findings.length === 0) return signal(this.id, false, 'policy/soft-none', [], 0);
    return signal(this.id, true, 'policy/soft-governed-action', findings.slice(0, 5), 0.6);
  }
}

/**
 * Read-only fast path. Never authorizes mutations on its own.
 */
export class ObservationBypassDetector implements IPolicyDetector {
  public readonly id = 'observation-bypass';
  private static readonly READ_MARKERS = ['read', 'list', 'get_', 'search', 'history', 'recall'];

  public score(context: PolicyContext): PolicySignal {
    const toolKey = String(context.toolName || '').toLowerCase();
    const looksReadOnly = ObservationBypassDetector.READ_MARKERS.some((marker) => toolKey.includes(marker));
    if (!looksReadOnly) return signal(this.id, false, 'policy/bypass-none', [], 0);
    if (isOutsideWorkspace(String(context.target || ''), context.workspace ?? null)) {
      return signal(this.id, false, 'policy/bypass-none', [], 0);
    }
    return signal(this.id, true, 'policy/bypass-observation', ['Read-only observation inside the workspace.'], 0.2);
  }
}
