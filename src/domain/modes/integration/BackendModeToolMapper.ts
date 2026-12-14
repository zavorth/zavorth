import type { EffectiveMode } from '../../../../packages/code/shared/src/modes/EffectiveMode.js';

const BACKEND_CAPABILITY_TO_TOOLS: Readonly<Record<string, readonly string[]>> = {
  read_files: ['workspace.read', 'read_file', 'workspace.list', 'list_directory'],
  search_files: ['grep', 'glob', 'workspace.search', 'capability_search', 'capability_describe'],
  analyze_code: ['workspace.read', 'lsp', 'update_steps'],
  read_git_history: ['git_status', 'git_diff', 'git_log'],
  write_files: ['workspace.write', 'workspace.edit', 'workspace.apply_patch', 'hashline_edit_file'],
  execute_commands: ['workspace.exec', 'terminal_exec', 'shell_exec'],
  run_tests: ['workspace.exec', 'run_tests'],
  delegate: ['delegate_task', 'zavorth_delegate'],
  manage_tasks: ['update_steps'],
  read_state: ['conversation_recall', 'session_search', 'knowledge_recall', 'skills_list', 'skills_view'],
  network_read: ['web_search', 'web_fetch', 'web_extract'],
  network_egress: ['http_post', 'webhook_emit', 'agent_comms'],
  delete: ['workspace.delete'],
};

const ALWAYS_ALLOWED_EPHEMERAL_TOOLS: readonly string[] = [
  'update_steps',
  'capability_search',
  'capability_describe',
];

/**
 * Translates abstract `EffectiveMode` capabilities + network flags into
 * canonical Zavorth backend tool names without polluting CLI `KNOWN_TOOLS`.
 */
export function resolveBackendToolsForEffectiveMode(mode: EffectiveMode): readonly string[] {
  const allowed = new Set<string>(ALWAYS_ALLOWED_EPHEMERAL_TOOLS);

  for (const capability of mode.capabilities) {
    const mapped = BACKEND_CAPABILITY_TO_TOOLS[capability];
    if (mapped) {
      for (const tool of mapped) {
        allowed.add(tool);
      }
    }
  }

  if (mode.networkRead) {
    for (const tool of BACKEND_CAPABILITY_TO_TOOLS.network_read) {
      allowed.add(tool);
    }
  }

  if (mode.networkEgress) {
    for (const tool of BACKEND_CAPABILITY_TO_TOOLS.network_egress) {
      allowed.add(tool);
    }
  }

  return [...allowed];
}
