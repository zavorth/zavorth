/**
 * Universal interrupt steering contract. One gesture, every surface: the decision
 * of whether an interrupt may fire is canonical (busy + draft-free), while each
 * surface keeps ownership of its own abort mechanism.
 */
export type KnownInterruptSurface = 'cli-tui' | 'companion' | 'web-control' | 'channel-gateway';

/** Any surface identifier may steer interrupts; the known literals document the built-in surfaces. */
export type InterruptSurface = KnownInterruptSurface | (string & NonNullable<unknown>);

export interface InterruptRequestContext {
  readonly surface: InterruptSurface;
  readonly sessionId?: string;
  readonly isBusy: boolean;
  readonly hasDraft: boolean;
  readonly draftText?: string | null;
}

export type InterruptOutcomeReason = 'interrupted' | 'draft-present' | 'not-busy';

export interface InterruptDecision {
  readonly interrupted: boolean;
  readonly reason: InterruptOutcomeReason;
  readonly surface: InterruptSurface;
  readonly sessionId: string | null;
  readonly at: string;
  /** Draft content preserved verbatim so no surface ever loses composer text to an interrupt gesture. */
  readonly preservedDraftText: string | null;
}

export interface InterruptSteeringEvent {
  readonly type: 'steering.interrupt';
  readonly decision: InterruptDecision;
}

export interface InterruptSessionHooks {
  abort(reason: string): void;
}

export interface InterruptSteeringControllerOptions {
  readonly now?: () => Date;
}

/**
 * Canonical `steering.interrupt` engine: only a busy surface without a composer
 * draft may be interrupted. Channel surfaces register their session abort hooks;
 * local surfaces (CLI TUI) may execute their own abort while still routing the
 * decision and event through this controller.
 */
export class InterruptSteeringController {
  private readonly now: () => Date;
  private readonly sessions = new Map<string, InterruptSessionHooks>();
  private readonly listeners = new Set<(event: InterruptSteeringEvent) => void>();

  constructor(options: InterruptSteeringControllerOptions = {}) {
    this.now = options.now || (() => new Date());
  }

  /** Registers the abort hook for a session; the returned disposer removes it. */
  public registerSession(sessionId: string, hooks: InterruptSessionHooks): () => void {
    this.sessions.set(sessionId, hooks);
    return () => {
      this.sessions.delete(sessionId);
    };
  }

  public hasActiveSession(sessionId?: string): boolean {
    if (sessionId !== undefined) {
      return this.sessions.has(sessionId);
    }
    return this.sessions.size > 0;
  }

  /** Subscribes to interrupt events; the returned disposer removes the listener. */
  public onInterrupt(listener: (event: InterruptSteeringEvent) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public requestInterrupt(context: InterruptRequestContext): InterruptDecision {
    const decision: InterruptDecision = {
      interrupted: context.isBusy && !context.hasDraft,
      reason: !context.isBusy ? 'not-busy' : context.hasDraft ? 'draft-present' : 'interrupted',
      surface: context.surface,
      sessionId: context.sessionId ?? null,
      at: this.now().toISOString(),
      preservedDraftText: context.draftText ?? null,
    };

    if (!decision.interrupted) {
      return decision;
    }

    if (decision.sessionId !== null) {
      const session = this.sessions.get(decision.sessionId);
      if (session) {
        session.abort('steering.interrupt');
      }
    } else {
      // Broadcast interrupts (companion devices without session context) stop every active session.
      for (const session of this.sessions.values()) {
        session.abort('steering.interrupt');
      }
    }

    const event: InterruptSteeringEvent = { type: 'steering.interrupt', decision };
    for (const listener of this.listeners) {
      listener(event);
    }
    return decision;
  }
}

/**
 * Shared process-level controller. Channel dispatches, the CLI TUI, and the
 * companion satellite all route through this single instance so one interrupt
 * gesture reaches every surface that registered an active session.
 */
const defaultInterruptSteeringController = new InterruptSteeringController();

export function getDefaultInterruptSteeringController(): InterruptSteeringController {
  return defaultInterruptSteeringController;
}
