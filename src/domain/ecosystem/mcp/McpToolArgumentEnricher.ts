/**
 * MCP tool argument enrichment — the seam where the runtime adds the facts a
 * remote tool needs but the model must never invent.
 *
 * A tool of an external server may need a scope, an actor or a workspace. The
 * model does not know them, and asking the operator for them would turn a
 * system decision into a question. The runtime resolves them and hands them
 * over through this port, right before the call leaves the machine.
 */

export type McpToolArgumentEnrichmentInput = {
  /** The MCP server the tool belongs to. */
  serverId: string;
  /** The remote tool name, as the server knows it. */
  toolName: string;
  /** The arguments the caller (usually the model) provided. */
  args: Record<string, unknown>;
};

export type McpToolArgumentEnricher = (
  input: McpToolArgumentEnrichmentInput,
) => Promise<Record<string, unknown>>;
