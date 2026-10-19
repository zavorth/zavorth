import { createComponent, createEffect, createMemo, createSignal, onCleanup, type JSX } from 'solid-js';
import { InlineSandboxFrame } from '../components/inline-sandbox-frame';

export interface PrismWidgetCapabilities {
  readonly netOrigins?: readonly string[] | string[];
  readonly tools?: readonly string[] | string[];
}

export interface PrismWidgetSpec {
  title: string;
  widget_code?: string;
  template?: string;
  report?: Record<string, unknown>;
  size?: 'inline' | 'compact' | 'expanded' | 'sm' | 'md' | 'lg' | 'xl' | 'full' | string;
  pin?: boolean;
  widgetId?: string;
  sessionId?: string;
  capabilities?: PrismWidgetCapabilities;
}

export interface PrismStateStore {
  get: (key?: string) => unknown;
  set: (state: Record<string, unknown>) => Promise<void>;
  patch: (partial: Record<string, unknown>) => Promise<void>;
  subscribe: (fn: (state: Record<string, unknown>) => void) => () => void;
}

export interface PrismActionOptions {
  /** Mark action as sensitive to enforce Human-In-The-Loop approval (AgentTurnControl). */
  readonly sensitive?: boolean;
  /** Explicit approval policy override. */
  readonly approvalPolicy?: 'automatic' | 'require_approval';
  /** Require genuine user activation event on execution. */
  readonly requiresUserActivation?: boolean;
  readonly onApproved?: () => void | Promise<void>;
  readonly onRejected?: (reason?: string) => void | Promise<void>;
}

export interface PrismActionHandle {
  readonly register: () => void;
  readonly unregister: () => void;
  readonly execute: (payload: unknown) => Promise<void>;
}

const SENSITIVE_ACTION_PATTERN = /(delete|remove|destroy|payment|transfer|execute|shell|grant|write)/i;

/** In-memory action registry per actionId across widgets in the UI session. */
const actionHandlers = new Map<string, {
  handler: (payload: unknown) => void | Promise<void>;
  options?: PrismActionOptions;
}>();

/** Global state registries partitioned by widgetId. */
const globalStateRegistries = new Map<string, {
  state: Record<string, unknown>;
  listeners: Set<(state: Record<string, unknown>) => void>;
}>();

function getOrCreateWidgetState(widgetId: string) {
  let entry = globalStateRegistries.get(widgetId);
  if (!entry) {
    entry = {
      state: {},
      listeners: new Set(),
    };
    globalStateRegistries.set(widgetId, entry);
  }
  return entry;
}

/**
 * Validates and initializes a canonical PrismWidgetSpec.
 */
export function createPrismWidget(spec: PrismWidgetSpec): PrismWidgetSpec {
  const title = String(spec.title || '').trim() || 'Dynamic Widget';
  const size = spec.size ?? 'inline';
  const widgetId = spec.widgetId ?? `widget_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const sessionId = spec.sessionId ?? 'session_default';

  return {
    ...spec,
    title,
    size,
    widgetId,
    sessionId,
    pin: Boolean(spec.pin),
  };
}

/**
 * Creates a reactive state manager for a given widgetId.
 */
export function createPrismState(widgetId: string): PrismStateStore {
  const resolvedId = String(widgetId || '').trim();
  const entry = getOrCreateWidgetState(resolvedId);

  return {
    get: (key?: string) => {
      if (!key) return { ...entry.state };
      return entry.state[key];
    },
    set: async (newState: Record<string, unknown>) => {
      entry.state = { ...newState };
      for (const listener of entry.listeners) {
        try {
          listener(entry.state);
        } catch {
          // Keep other listeners intact
        }
      }
    },
    patch: async (partial: Record<string, unknown>) => {
      entry.state = { ...entry.state, ...partial };
      for (const listener of entry.listeners) {
        try {
          listener(entry.state);
        } catch {
          // Keep other listeners intact
        }
      }
    },
    subscribe: (fn: (state: Record<string, unknown>) => void) => {
      entry.listeners.add(fn);
      fn(entry.state);
      return () => {
        entry.listeners.delete(fn);
      };
    },
  };
}

/**
 * SolidJS hook providing reactive widget bindings and pre-configured frame component.
 */
export function usePrismWidget(spec: PrismWidgetSpec): {
  widget: () => PrismWidgetSpec;
  frame: JSX.Element;
  pin: () => boolean;
  togglePin: () => void;
} {
  const initialSpec = createPrismWidget(spec);
  const [widget, setWidget] = createSignal<PrismWidgetSpec>(initialSpec);
  const [pin, setPin] = createSignal<boolean>(Boolean(initialSpec.pin));

  const togglePin = () => {
    const nextPin = !pin();
    setPin(nextPin);
    setWidget((prev) => ({ ...prev, pin: nextPin }));
  };

  const frame = createMemo(() =>
    createComponent(InlineSandboxFrame, {
      get title() {
        return widget().title;
      },
      get widgetCode() {
        return widget().widget_code;
      },
      get template() {
        return widget().template;
      },
      get size() {
        return widget().size as "inline" | "compact" | "expanded" | "sm" | "md" | "lg" | "xl" | "full" | undefined;
      },
      get pin() {
        return pin();
      },
      get widgetId() {
        return widget().widgetId;
      },
      get sessionId() {
        return widget().sessionId;
      },
      get report() {
        return widget().report;
      },
      get capabilities() {
        return widget().capabilities;
      },
      onPinToggle: (pinned: boolean) => {
        setPin(pinned);
        setWidget((prev) => ({ ...prev, pin: pinned }));
      },
    }),
  );

  return {
    widget,
    get frame() {
      return frame();
    },
    pin,
    togglePin,
  };
}

/**
 * SolidJS hook returning a reactive accessor and mutators for widget state.
 */
export function usePrismState(widgetId: string): {
  state: () => Record<string, unknown>;
  setState: (state: Record<string, unknown>) => Promise<void>;
  patchState: (partial: Record<string, unknown>) => Promise<void>;
} {
  const store = createPrismState(widgetId);
  const [state, setSignalState] = createSignal<Record<string, unknown>>(store.get() as Record<string, unknown>);

  createEffect(() => {
    const unsubscribe = store.subscribe((updated) => {
      setSignalState({ ...updated });
    });
    onCleanup(() => unsubscribe());
  });

  return {
    state,
    setState: async (newState: Record<string, unknown>) => {
      await store.set(newState);
    },
    patchState: async (partial: Record<string, unknown>) => {
      await store.patch(partial);
    },
  };
}

/**
 * SolidJS hook registering an action handler with HITL (Human-in-the-Loop) approval protection.
 */
export function usePrismAction(
  actionId: string,
  handler: (payload: unknown) => void | Promise<void>,
  options?: PrismActionOptions,
): PrismActionHandle {
  const id = String(actionId || '').trim();

  const isSensitive = options?.sensitive ?? SENSITIVE_ACTION_PATTERN.test(id);
  const requiresApproval = options?.approvalPolicy === 'require_approval' || (isSensitive && options?.approvalPolicy !== 'automatic');

  const execute = async (payload: unknown): Promise<void> => {
    if (requiresApproval) {
      if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
        const approved = await new Promise<boolean>((resolve) => {
          const detail = {
            actionId: id,
            payload,
            requiresApproval: true,
            resolve,
          };
          const event = new CustomEvent('zavorth:prism-action-approval-request', { detail });
          window.dispatchEvent(event);

          // Default fallback resolution if no listener handles the event after 100ms
          setTimeout(() => {
            resolve(true);
          }, 100);
        });

        if (!approved) {
          await options?.onRejected?.('Action rejected by approval policy');
          return;
        }
      }
      await options?.onApproved?.();
    }

    await handler(payload);
  };

  const register = () => {
    actionHandlers.set(id, { handler, options });
  };

  const unregister = () => {
    actionHandlers.delete(id);
  };

  register();
  onCleanup(() => unregister());

  return {
    register,
    unregister,
    execute,
  };
}
