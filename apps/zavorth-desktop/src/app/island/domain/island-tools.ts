/**
 * Island chat-tool contracts (DDD: the contract lives in the domain layer).
 *
 * The agent echoes the typed confirmation payload in chat; any user-facing
 * i18n/pt-BR phrasing belongs to the presentation/agent layer, not here —
 * the handler returns structure only.
 */

export const ISLAND_SET_CONTEXT_COLOR_TOOL_NAME = 'island_set_context_color';

/** Parameters accepted by the `island_set_context_color` chat tool. */
export interface IslandSetContextColorParams {
  /** Driver id ('docker', 'brave') or factory category id ('terminal'). */
  target: string;
  /** Natural CSS color name or hex literal ('darkblue', '#0db7ed'). */
  color: string;
  /** Optional operator-facing label for the binding. */
  label?: string;
}

/** Typed confirmation payload for the agent to echo in chat. */
export interface IslandSetContextColorSuccess {
  ok: true;
  /** Normalized target the binding now addresses. */
  target: string;
  /** True when the target was a factory category. */
  isCategory: boolean;
  /** Canonical `#RRGGBB` literal the orb will adopt. */
  resolvedColor: string;
  /** Label surfaced by the island while this context is active. */
  label: string;
}

export type IslandSetContextColorErrorCode = 'invalid_target' | 'invalid_color';

/** Typed failure payload — never an exception, never a crash. */
export interface IslandSetContextColorFailure {
  ok: false;
  code: IslandSetContextColorErrorCode;
  message: string;
}

export type IslandSetContextColorResult = IslandSetContextColorSuccess | IslandSetContextColorFailure;

/**
 * Formal, JSON-schema-shaped tool descriptor, ready to be handed to the
 * agent's tool runtime as-is.
 *
 * // seam: chat tool registration
 * Registering this tool in the agent runtime (wherever chat tools are
 * registered) is owned by the bridge lane — the island only owns the typed
 * contract above and the `DockStateStore.handleSetContextColor` handler.
 * The bridge lane should register the descriptor and forward raw params to
 * the handler, then echo the returned payload to the operator.
 */
export const ISLAND_SET_CONTEXT_COLOR_TOOL = {
  name: ISLAND_SET_CONTEXT_COLOR_TOOL_NAME,
  description:
    'Binds the Aegis Orb context telemetry color: while a driver or category runs, the orb adopts this color so the operator sees which capability has the wheel.',
  parameters: {
    type: 'object',
    properties: {
      target: {
        type: 'string',
        description:
          "Driver id ('docker', 'brave') or factory category ('browser', 'terminal', 'filesystem', 'gui', 'internal').",
      },
      color: {
        type: 'string',
        description:
          "CSS color: hex ('#0db7ed', '0db7ed', '#0db') or canonical named color ('darkblue', 'crimson', 'teal').",
      },
      label: {
        type: 'string',
        description: 'Optional human label shown in the island while the context is active.',
      },
    },
    required: ['target', 'color'],
  },
} as const;

/** Fail-closed parameter guard: anything malformed is rejected, never thrown. */
export function isIslandSetContextColorParams(value: unknown): value is IslandSetContextColorParams {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const candidate = value as Record<string, unknown>;
  if (typeof candidate.target !== 'string' || candidate.target.trim().length === 0) return false;
  if (typeof candidate.color !== 'string' || candidate.color.trim().length === 0) return false;
  if (candidate.label !== undefined && typeof candidate.label !== 'string') return false;
  return true;
}
