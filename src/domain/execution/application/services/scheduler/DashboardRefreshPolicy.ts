/**
 * DashboardRefreshPolicy — enforces strictly read-only execution for
 * scheduled dashboard widget refresh runs.
 *
 * A widget refresh run may read connectors, web/browser data, or files and
 * call `update_widget`, but can NEVER post messages to chat, hand off to
 * other agents, or execute external write mutations.
 */

export interface DashboardRefreshToolPolicyInput {
  readonly toolName: string;
  readonly isReadOnlyTool: boolean;
}

export interface DashboardRefreshToolPolicyDecision {
  readonly allowed: boolean;
  readonly reason: string;
}

const ALWAYS_ALLOWED_WIDGET_TOOLS: ReadonlySet<string> = new Set([
  'update_widget',
  'read_widget',
  'list_dashboards',
]);

const FORBIDDEN_WIDGET_REFRESH_TOOLS: ReadonlySet<string> = new Set([
  'send_message',
  'post_chat_message',
  'handoff',
  'delegate_subagent',
  'delete_widget',
  'share_dashboard',
]);

export function evaluateDashboardRefreshToolPolicy(
  input: DashboardRefreshToolPolicyInput,
): DashboardRefreshToolPolicyDecision {
  const normalized = input.toolName.trim().toLowerCase();
  if (!normalized) {
    return { allowed: false, reason: 'empty_tool_name' };
  }
  if (ALWAYS_ALLOWED_WIDGET_TOOLS.has(normalized)) {
    return { allowed: true, reason: 'widget_state_tool_allowed' };
  }
  if (FORBIDDEN_WIDGET_REFRESH_TOOLS.has(normalized)) {
    return { allowed: false, reason: 'chat_or_handoff_forbidden_in_widget_refresh' };
  }
  if (input.isReadOnlyTool) {
    return { allowed: true, reason: 'read_only_tool_allowed' };
  }
  return { allowed: false, reason: 'write_tool_forbidden_in_widget_refresh' };
}
