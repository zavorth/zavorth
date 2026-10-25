/**
 * MCP cost estimates (F7 wake-up) - the data that feeds the session cost cap.
 *
 * The cost cap itself is USD-canonical and currency-agnostic; what it lacked
 * was input: MCP servers do not report per-call cost, so every call counted
 * $0 and the money ceiling could never trigger. This registry is the honest
 * fix - operator-owned ESTIMATES, data not code:
 *
 *   - exact tool estimate:  "stripe:create_charge": 0.05
 *   - per-server wildcard:  "filesystem:*": 0.001
 *   - fallback default:     defaultUsdPerCall applies to everything else
 *
 * Unknown tools with no default still count $0 (fail-open on money knowledge,
 * fail-closed on execution). Estimates are disclosed, never invented at
 * runtime: the cap's reason strings always show the amounts it used.
 */
export interface McpCostEstimateData {
  /** Fallback USD estimate for any call without an explicit entry. Default 0. */
  readonly defaultUsdPerCall?: number;
  /** Map of "serverId:toolName" (or "serverId:*") to estimated USD per call. */
  readonly tools?: Readonly<Record<string, number>>;
}

export class McpCostEstimateRegistry {
  private readonly defaultUsdPerCall: number;
  private readonly tools: Readonly<Record<string, number>>;

  public constructor(data: McpCostEstimateData = {}) {
    this.defaultUsdPerCall = sanitizeUsd(data.defaultUsdPerCall) ?? 0;
    this.tools = Object.fromEntries(
      Object.entries(data.tools ?? {}).filter(([, value]) => sanitizeUsd(value) !== null),
    );
  }

  /**
   * The estimate for one call: exact tool match wins, then the server
   * wildcard, then the configured default. Never negative, never invented.
   */
  public estimateUsdFor(serverId: string, toolName: string): number {
    const exact = sanitizeUsd(this.tools[`${serverId}:${toolName}`]);
    if (exact !== null) return exact;
    const wildcard = sanitizeUsd(this.tools[`${serverId}:*`]);
    if (wildcard !== null) return wildcard;
    return this.defaultUsdPerCall;
  }

  /** Snapshot for the cost_cap chat action and diagnostics. */
  public describe(): { defaultUsdPerCall: number; entries: number } {
    return { defaultUsdPerCall: this.defaultUsdPerCall, entries: Object.keys(this.tools).length };
  }
}

function sanitizeUsd(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return null;
  return value;
}
