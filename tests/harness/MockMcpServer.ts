/**
 * MockMcpServer — deterministic in-process MCP (Model Context Protocol) server
 * for the offline test harness.
 *
 * Speaks JSON-RPC 2.0 with the subset of MCP methods the agent runtime uses:
 * initialize, tools/list and tools/call. Tool results are declarative fixtures
 * consumed in order (sequential claims). When the queue for a tool is empty the
 * server fails closed with a JSON-RPC error, so tests never receive fabricated
 * data. Every call is journaled for assertions. Zero network, zero I/O,
 * millisecond latency.
 */

/** JSON-RPC 2.0 request envelope. */
export interface JsonRpcRequest {
  jsonrpc: '2.0';
  id: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

/** JSON-RPC 2.0 error object. */
export interface JsonRpcError {
  code: number;
  message: string;
  data?: unknown;
}

/** JSON-RPC 2.0 response envelope (result or error, never both). */
export interface JsonRpcResponse {
  jsonrpc: '2.0';
  id: string | number | null;
  result?: unknown;
  error?: JsonRpcError;
}

/** MCP tool descriptor advertised by tools/list. */
export interface McpToolDefinition {
  name: string;
  description?: string;
  inputSchema?: Record<string, unknown>;
}

/** MCP tool call result content block. */
export interface McpContentBlock {
  type: 'text';
  text: string;
}

/** MCP tools/call result. */
export interface McpToolResult {
  content: McpContentBlock[];
  isError?: boolean;
}

/** Declarative queued result for a tool (consumed in order). */
export interface McpResultFixture {
  tool: string;
  result: McpToolResult;
}

/** MCP server identity returned by initialize. */
export interface McpServerInfo {
  name: string;
  version: string;
}

/** Journal entry for every handled request. */
export interface McpJournalEntry {
  method: string;
  tool?: string;
  /** True when the response carried a JSON-RPC error. */
  isError: boolean;
}

/** Standard JSON-RPC error codes used by the mock. */
export const JsonRpcErrorCode = {
  ParseError: -32700,
  InvalidRequest: -32600,
  MethodNotFound: -32601,
  InvalidParams: -32602,
  InternalError: -32603,
} as const;

/** Error thrown when a tool's result queue is exhausted (fail-closed). */
export class McpQueueExhaustedError extends Error {
  readonly tool: string;
  constructor(tool: string) {
    super(`MockMcpServer: result queue exhausted for tool "${tool}" (fail-closed)`);
    this.name = 'McpQueueExhaustedError';
    this.tool = tool;
  }
}

export interface MockMcpServerOptions {
  serverInfo?: McpServerInfo;
  protocolVersion?: string;
}

const DEFAULT_PROTOCOL_VERSION = '2024-11-05';
const DEFAULT_SERVER_INFO: McpServerInfo = { name: 'mock-mcp-server', version: '1.0.0' };

export class MockMcpServer {
  private readonly tools = new Map<string, McpToolDefinition>();
  private readonly resultQueues = new Map<string, McpResultFixture[]>();
  private readonly serverInfo: McpServerInfo;
  private protocolVersion: string;
  private readonly journal: McpJournalEntry[] = [];
  private initialized = false;

  constructor(options: MockMcpServerOptions = {}) {
    this.serverInfo = options.serverInfo ?? { ...DEFAULT_SERVER_INFO };
    this.protocolVersion = options.protocolVersion ?? DEFAULT_PROTOCOL_VERSION;
  }

  /** Applies server-level configuration from a fixture section. */
  configure(config: { serverInfo?: McpServerInfo; protocolVersion?: string }): void {
    if (config.serverInfo) {
      this.serverInfo.name = config.serverInfo.name;
      this.serverInfo.version = config.serverInfo.version;
    }
    if (config.protocolVersion) {
      this.protocolVersion = config.protocolVersion;
    }
  }

  /** Registers a tool in the catalog (idempotent by name, last wins). */
  addTool(tool: McpToolDefinition): void {
    this.tools.set(tool.name, tool);
  }

  addTools(tools: McpToolDefinition[]): void {
    for (const tool of tools) {
      this.addTool(tool);
    }
  }

  /** Appends results to the queue of a tool. */
  addResult(fixture: McpResultFixture): void {
    const queue = this.resultQueues.get(fixture.tool) ?? [];
    queue.push(fixture);
    this.resultQueues.set(fixture.tool, queue);
  }

  addResults(fixtures: McpResultFixture[]): void {
    for (const fixture of fixtures) {
      this.addResult(fixture);
    }
  }

  /**
   * Handles a JSON-RPC 2.0 request. Notifications (id: null) produce no
   * response (returns null). Every call is journaled.
   */
  handle(request: JsonRpcRequest): JsonRpcResponse | null {
    const isNotification = request.id === null || request.id === undefined;
    try {
      const result = this.dispatch(request);
      if (isNotification) {
        this.journal.push({ method: request.method, isError: false });
        return null;
      }
      this.journal.push({ method: request.method, tool: this.extractTool(request), isError: false });
      return { jsonrpc: '2.0', id: request.id, result };
    } catch (error) {
      const jsonRpcError = this.toJsonRpcError(error);
      if (isNotification) {
        this.journal.push({
          method: request.method,
          tool: this.extractTool(request),
          isError: true,
        });
        return null;
      }
      this.journal.push({
        method: request.method,
        tool: this.extractTool(request),
        isError: true,
      });
      return { jsonrpc: '2.0', id: request.id, error: jsonRpcError };
    }
  }

  /** Returns a copy of the journal. */
  getJournal(): McpJournalEntry[] {
    return [...this.journal];
  }

  /** True when initialize has completed successfully. */
  isInitialized(): boolean {
    return this.initialized;
  }

  /** Clears journal, queues and initialization state; keeps the tool catalog. */
  reset(): void {
    this.journal.length = 0;
    this.resultQueues.clear();
    this.initialized = false;
  }

  private dispatch(request: JsonRpcRequest): unknown {
    switch (request.method) {
      case 'initialize':
        return this.handleInitialize();
      case 'tools/list':
        return this.handleToolsList();
      case 'tools/call':
        return this.handleToolsCall(request);
      default:
        throw new JsonRpcException(
          JsonRpcErrorCode.MethodNotFound,
          `MockMcpServer: unknown method "${request.method}"`,
        );
    }
  }

  private handleInitialize(): unknown {
    this.initialized = true;
    return {
      protocolVersion: this.protocolVersion,
      capabilities: { tools: { listChanged: false } },
      serverInfo: { ...this.serverInfo },
    };
  }

  private handleToolsList(): unknown {
    return { tools: [...this.tools.values()].map((tool) => ({ ...tool })) };
  }

  private handleToolsCall(request: JsonRpcRequest): unknown {
    const params = request.params as { name?: unknown; arguments?: unknown } | undefined;
    if (!params || typeof params.name !== 'string') {
      throw new JsonRpcException(
        JsonRpcErrorCode.InvalidParams,
        'MockMcpServer: tools/call requires params.name (string)',
      );
    }
    const toolName = params.name;
    if (!this.tools.has(toolName)) {
      throw new JsonRpcException(
        JsonRpcErrorCode.InvalidParams,
        `MockMcpServer: unknown tool "${toolName}"`,
      );
    }
    const queue = this.resultQueues.get(toolName);
    if (!queue || queue.length === 0) {
      throw new McpQueueExhaustedError(toolName);
    }
    const consumed = queue.shift();
    return consumed ? { ...consumed.result, content: consumed.result.content.map((block) => ({ ...block })) } : undefined;
  }

  private extractTool(request: JsonRpcRequest): string | undefined {
    const params = request.params as { name?: unknown } | undefined;
    return typeof params?.name === 'string' ? params.name : undefined;
  }

  private toJsonRpcError(error: unknown): JsonRpcError {
    if (error instanceof JsonRpcException) {
      return { code: error.code, message: error.message };
    }
    if (error instanceof McpQueueExhaustedError) {
      return {
        code: JsonRpcErrorCode.InternalError,
        message: error.message,
        data: { tool: error.tool },
      };
    }
    return {
      code: JsonRpcErrorCode.InternalError,
      message: error instanceof Error ? error.message : 'MockMcpServer: unexpected error',
    };
  }
}

/** Internal exception carrying a JSON-RPC error code. */
class JsonRpcException extends Error {
  readonly code: number;
  constructor(code: number, message: string) {
    super(message);
    this.name = 'JsonRpcException';
    this.code = code;
  }
}
