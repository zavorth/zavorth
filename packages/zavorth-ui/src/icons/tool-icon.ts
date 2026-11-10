import type { IconName } from './registry';

/**
 * Icon for a tool invocation.
 *
 * The tool name is whatever the gateway reported. Anything the registry does
 * not know about falls back to a neutral glyph, because an unknown tool must
 * still be readable — a wrong-but-specific icon is worse than a generic one.
 */
const TOOL_ICONS: Readonly<Record<string, IconName>> = {
  bash: 'editor.terminal',
  'codebase-search': 'editor.symbol-method',
  edit: 'editor.file-code',
  'fetch-web': 'chrome.world',
  glob: 'editor.list-tree',
  grep: 'editor.search',
  list: 'editor.list-flat',
  read: 'editor.file-code',
  shell: 'editor.terminal',
  task: 'editor.agent-team',
  'todo-write': 'editor.checklist',
  'web-fetch': 'chrome.world',
  'web-search': 'chrome.search',
  write: 'editor.file-code',
};

const FALLBACK_TOOL_ICON: IconName = 'editor.tools';

/**
 * Resolves the icon for a tool name.
 *
 * The lookup is tolerant on purpose: tools come from the runtime and the set
 * grows without the UI being rebuilt.
 */
export function resolveToolIcon(toolName: string): IconName {
  return TOOL_ICONS[toolName.toLowerCase()] ?? FALLBACK_TOOL_ICON;
}
