import fs from 'node:fs';
import path from 'node:path';
import { ZAVORTH_DESKTOP_SLOT_NAMES } from './ZavorthPluginManifestContract.js';
import { ALLOWED_PLUGIN_PERMISSIONS } from './PluginBundleValidator.js';
import {
  getSharedZavorthPluginKernel,
  type ZavorthPluginKernel,
} from './ZavorthPluginKernel.js';

export const ZAVORTH_CREATOR_PRESET_ID = 'zavorth-creator' as const;

export interface ZavorthSdkMethodDescriptor {
  readonly method: string;
  readonly permission: string;
  readonly summary: string;
}

export const ZAVORTH_CREATOR_SDK_CAPABILITIES: readonly ZavorthSdkMethodDescriptor[] = [
  {
    method: 'theme.get()',
    permission: 'theme.read',
    summary: 'Reads active desktop theme tokens, colors, and appearance mode.',
  },
  {
    method: 'session.get()',
    permission: 'session.read',
    summary: 'Reads active conversation ID, title, and session metadata.',
  },
  {
    method: 'workspace.get()',
    permission: 'workspace.read',
    summary: 'Reads active workspace path and project context.',
  },
  {
    method: 'chat.sendPrompt(prompt)',
    permission: 'chat.send',
    summary: 'Dispatches a prompt into the active Zavorth chat surface.',
  },
  {
    method: 'surface.open(surfaceId)',
    permission: 'surface.navigate',
    summary: 'Navigates the desktop shell to a view or registered plugin tab.',
  },
  {
    method: 'ui.toast(message, tone)',
    permission: 'ui.toast',
    summary: 'Displays a non-blocking status toast in the desktop shell.',
  },
  {
    method: 'storage.get(key) / storage.set(key, value)',
    permission: 'storage',
    summary: 'Reads and writes plugin-scoped persistent state.',
  },
];

export interface ZavorthCreatorPresetDescriptor {
  readonly presetId: typeof ZAVORTH_CREATOR_PRESET_ID;
  readonly title: string;
  readonly forgeToolName: string;
  readonly supportedActions: readonly string[];
  readonly desktopSlots: readonly string[];
  readonly allowedPermissions: readonly string[];
  readonly sdkMethods: readonly ZavorthSdkMethodDescriptor[];
}

export function getCreatorPresetDescriptor(): ZavorthCreatorPresetDescriptor {
  return {
    presetId: ZAVORTH_CREATOR_PRESET_ID,
    title: 'Zavorth Forge Creator Mode',
    forgeToolName: 'zavorth_forge',
    supportedActions: [
      'inspect',
      'inspect_plugin',
      'forge_plugin',
      'edit_plugin',
      'forge_skill',
      'rollback',
      'history',
    ],
    desktopSlots: [...ZAVORTH_DESKTOP_SLOT_NAMES],
    allowedPermissions: [...ALLOWED_PLUGIN_PERMISSIONS],
    sdkMethods: [...ZAVORTH_CREATOR_SDK_CAPABILITIES],
  };
}

export interface CreatorInspectSnapshot {
  readonly skills?: readonly string[];
  readonly plugins?: readonly string[];
  readonly registeredServices?: readonly string[];
}

/**
 * Builds the live Creator Mode system prompt context injected when an agent
 * creates, inspects, or upgrades Zavorth skills and plugins.
 */
export function buildCreatorModePromptContext(snapshot?: CreatorInspectSnapshot): string {
  const sdkLines = ZAVORTH_CREATOR_SDK_CAPABILITIES.map(
    (item) => `- window.zavorth.${item.method} [permission: ${item.permission}] — ${item.summary}`
  ).join('\n');

  const slotsLine = ZAVORTH_DESKTOP_SLOT_NAMES.join(', ');
  const existingPluginsLine =
    snapshot?.plugins && snapshot.plugins.length > 0 ? snapshot.plugins.join(', ') : '(none)';
  const existingSkillsLine =
    snapshot?.skills && snapshot.skills.length > 0 ? snapshot.skills.join(', ') : '(none)';

  return [
    '# Zavorth Forge Creator Mode',
    'You are operating in Zavorth Creator Mode to inspect, create, and upgrade Zavorth skills and plugins.',
    '',
    '## Workflow Rules',
    '1. Always call `zavorth_forge` with `action: "inspect"` before creating a new plugin, or `action: "inspect_plugin"` before editing an existing plugin.',
    '2. Keep all plugin entries relative to the plugin directory (`ui.html`, `index.js`) with zero parent traversal (`..`).',
    '3. Declare only the minimum `permissions` required from the allowlist.',
    '4. Use `action: "edit_plugin"` to patch an existing forged plugin so multi-file backups and atomic `rollback` remain intact.',
    '',
    `## Available Desktop Slots`,
    slotsLine,
    '',
    '## Live `window.zavorth` Plugin SDK Contract',
    sdkLines,
    '',
    `## Current Workspace Inventory`,
    `- Existing plugins: ${existingPluginsLine}`,
    `- Existing skills: ${existingSkillsLine}`,
  ].join('\n');
}

function listCreatorDirectoryNames(dirPath: string): readonly string[] {
  if (!fs.existsSync(dirPath)) return [];
  return fs
    .readdirSync(dirPath, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
    .map((entry) => entry.name)
    .sort();
}

/**
 * Resolves the active Creator Mode prompt from ZavorthPluginKernel (`creator.promptBuilder`).
 * Returns null fail-closed if `zavorth.core.creator` is disabled or unregistered.
 */
export function resolveActiveCreatorModePrompt(
  projectRoot: string = process.cwd(),
  kernel: ZavorthPluginKernel = getSharedZavorthPluginKernel(),
): string | null {
  const builder = kernel.getService<(snapshot?: CreatorInspectSnapshot) => string>(
    'creator.promptBuilder',
  );
  if (typeof builder !== 'function') {
    return null;
  }
  return builder({
    plugins: listCreatorDirectoryNames(path.join(projectRoot, 'plugins')),
    skills: listCreatorDirectoryNames(path.join(projectRoot, 'skills')),
  });
}
