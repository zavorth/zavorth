/**
 * CLI chat welcome and context formatting.
 *
 * Owns the terminal chat welcome banner, the chat workspace/runtime labels,
 * the REPL context snapshot and the gateway snapshot renderer.
 */

import { collapseWhitespace, replaceAllCaseInsensitive } from '../../../i18n/caseInsensitiveReplace.js';
import * as path from 'path';
import { config } from '../../../shared/config/index.js';
import type { ZavorthCliFlags } from '../ZavorthCliContract.js';
import type { ZavorthGatewaySnapshot } from '../../../domain/gateway/application/ZavorthGatewayService.js';
import { CLI_REPL_HISTORY_FILE } from '../ZavorthCliReplConfig.js';
import { sanitizeHumanCliText } from '../ZavorthCliText.js';
import { paintCliTone, stripCliAnsi } from '../ZavorthCliVisualTheme.js';

import type { CliChatWelcomeSnapshot, CliContextSnapshot } from './CliSurfaceHelperTypes.js';
import { envString } from '@zavorth/config/runtimeEnv';

export function buildCliChatWelcomeSnapshot(): CliChatWelcomeSnapshot {
  return {
    surface: 'zavorth-cli',
    title: 'Zavorth',
    summary: 'I am ready. Write naturally; I will explain, plan, use tools when useful, and ask before sensitive work.',
    sections: [
      {
        title: 'Try this first',
        entries: [
          { command: 'review this module', summary: 'Inspect the current code and call out what deserves attention.' },
          { command: 'resume what we were doing', summary: 'Continue the active line of work.' },
          { command: 'compare what changed in this folder', summary: 'Summarize recent changes without making you hunt through files.' },
        ],
      },
      {
        title: 'Shortcuts',
        entries: [
          { command: 'status', summary: 'Check whether everything is ready.' },
          { command: 'doctor', summary: 'Find and fix setup problems.' },
          { command: 'history', summary: 'Show recent conversations.' },
          { command: 'new', summary: 'Start a fresh conversation.' },
          { command: 'quit', summary: 'Leave the chat.' },
        ],
      },
    ],
    notesTitle: 'Tip',
    notes: [
      'You do not need to memorize commands. Free text becomes an agent request automatically.',
    ],
  };
}

function clipCliChatText(value: string, maxWidth: number): string {
  const normalized = collapseWhitespace(stripCliAnsi(sanitizeHumanCliText(value))).trim();
  if (normalized.length <= maxWidth) {
    return normalized;
  }
  return `${normalized.slice(0, Math.max(0, maxWidth - 3)).trimEnd()}...`;
}

function formatCliChatWorkspaceLabel(): string {
  const workspace = String(config.defaultWorkspace || process.cwd()).trim() || process.cwd();
  const workspaceName = replaceAllCaseInsensitive(path.basename(workspace) || workspace, 'basilisk', 'workspace');
  const normalizedPath = replaceAllCaseInsensitive(workspace.replace(/\\/g, '/'), 'basilisk', 'workspace');
  return `${workspaceName} - ${normalizedPath}`;
}

function resolveCliChatCurrentModel(): string {
  const provider = String(config.llmProvider || 'runtime').trim();
  const normalizedProvider = provider.toLowerCase().replace(/[\s_-]+/g, '');
  const modelCandidatesByProvider: Record<string, Array<string | null | undefined>> = {
    gemini: [String(envString('GEMINI_MODEL') || ''), String(envString('GEMINI_MODEL') || '')],
    google: [String(envString('GEMINI_MODEL') || ''), String(envString('GEMINI_MODEL') || '')],
    aistudio: [config.aiStudioModel, String(envString('GEMINI_MODEL') || ''), String(envString('GEMINI_MODEL') || '')],
    gemma: [config.gemmaModel],
    openai: [config.openaiModel],
    deepseek: [config.deepseekModel],
    minimax: [config.minimaxModel],
    aigateway: [config.AIGatewayModel, config.openaiModel],
    openrouter: [config.openRouterModel],
    opencode: [config.openCodeModel],
    qwen: [config.qwenModel],
  };
  const candidates = modelCandidatesByProvider[normalizedProvider] || [];
  const model = candidates
    .map((candidate) => sanitizeHumanCliText(candidate || '').trim())
    .find(Boolean);
  return model || provider || 'current model';
}

function formatCliChatRuntimeLabel(): string {
  return `${resolveCliChatCurrentModel()} - natural chat`;
}

function formatCliChatCommand(entry: { command?: string; summary: string }): string {
  const command = sanitizeHumanCliText(entry.command || '').trim();
  const summary = sanitizeHumanCliText(entry.summary).trim();
  if (!command) {
    return `${paintCliTone('*', 'brand')} ${summary}`;
  }
  return [
    `${paintCliTone('>', 'brand')} ${paintCliTone(command, 'brand')}`,
    `  ${paintCliTone('->', 'muted')} ${summary}`,
  ].join('\n');
}

function formatCliChatFooter(shortcuts: Array<{ command?: string; summary: string }>): string {
  const shortcutLabels = shortcuts
    .map((entry) => sanitizeHumanCliText(entry.command || '').trim())
    .filter(Boolean);
  const shortcutLine = shortcutLabels.length > 0
    ? shortcutLabels.join(' | ')
    : 'status | doctor | history | quit';
  return [
    paintCliTone('--------------------------------------------------------', 'muted'),
    `${paintCliTone('...', 'muted')} shortcuts: ${shortcutLine}`,
    `${paintCliTone('safe', 'success')}: sensitive actions ask before they run`,
  ].join('\n');
}

export function formatCliChatWelcome(): string {
  const snapshot = buildCliChatWelcomeSnapshot();
  const examples = snapshot.sections[0]?.entries || [];
  const shortcuts = snapshot.sections[1]?.entries || [];
  const note = snapshot.notes[0] || 'Type a request in your own words.';
  const workspaceLabel = formatCliChatWorkspaceLabel();
  const runtimeLabel = formatCliChatRuntimeLabel();

  return [
    paintCliTone('* Runtime connected', 'success'),
    `${paintCliTone('zavorth', 'brand')} ${paintCliTone('agent', 'muted')} - ${paintCliTone(runtimeLabel, 'muted')}`,
    '',
    `${paintCliTone('workspace', 'muted')} ${clipCliChatText(workspaceLabel, 70)}`,
    '',
    `${paintCliTone("Hi, I'm Zavorth.", 'brand')} ${paintCliTone(sanitizeHumanCliText(snapshot.summary), 'muted')}`,
    '',
    `${paintCliTone('suggestions', 'muted')}`,
    examples.map((entry) => formatCliChatCommand(entry)).join('\n\n'),
    `${paintCliTone('tip', 'muted')}  ${sanitizeHumanCliText(note)}`,
    formatCliChatFooter(shortcuts),
  ].filter(Boolean).join('\n\n');
}

export function buildCliContextSnapshot(
  flags: Pick<ZavorthCliFlags, 'userId' | 'platform' | 'chatId' | 'sessionId' | 'workspaceHint'>,
  historyFile: string = CLI_REPL_HISTORY_FILE,
): CliContextSnapshot {
  return {
    surface: 'zavorth-cli',
    userId: flags.userId,
    platform: flags.platform,
    chatId: flags.chatId,
    sessionId: flags.sessionId,
    workspace: flags.workspaceHint || config.defaultWorkspace,
    workspaceHint: flags.workspaceHint,
    historyFile,
    notes: [
      'Native reads run directly through the official terminal.',
      'Free-form requests and short aliases use the same Zavorth runtime.',
    ],
  };
}

export function formatCliContextSnapshot(snapshot: CliContextSnapshot): string {
  return [
    'Zavorth terminal context',
    '',
    'Now',
    `- user: ${snapshot.userId}`,
    `- platform: ${snapshot.platform}`,
    `- chat: ${snapshot.chatId}`,
    `- session: ${snapshot.sessionId}`,
    '',
    'Useful files',
    `- workspace: ${snapshot.workspace}`,
    `- workspace hint: ${snapshot.workspaceHint || 'none; using default workspace'}`,
    `- history: ${snapshot.historyFile}`,
    '',
    'Notes',
    ...snapshot.notes.map((note) => `- ${note}`),
  ].join('\n');
}

export function formatGatewaySnapshot(snapshot: ZavorthGatewaySnapshot): string {
  return [
    'Zavorth gateway',
    sanitizeHumanCliText(snapshot.narrative.headline),
    '',
    'Now',
    `- ready channels: ${snapshot.summary.channelsReady}/${snapshot.summary.channelsTotal}`,
    `- runtime modes: ${snapshot.summary.runtimeModesReady}`,
    `- security: ${snapshot.summary.securityPosture}`,
    '',
    'Capacity',
    `- memory and artifacts: ${snapshot.summary.memoryArtifacts}`,
    `- teams: ${snapshot.summary.teams} | sessions: ${snapshot.summary.sessionTargets}`,
    `- tools: ${snapshot.summary.toolFamilies} families | plugins: ${snapshot.summary.plugins}`,
    '',
    'Mesh',
    `- companions pareados: ${snapshot.summary.nodesPaired}`,
    `- summary: ${sanitizeHumanCliText(snapshot.narrative.operatorSummary)}`,
  ].join('\n');
}
