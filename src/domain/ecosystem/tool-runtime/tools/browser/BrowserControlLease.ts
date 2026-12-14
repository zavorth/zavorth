import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { resolveZavorthDataDir } from '../../../../../shared/config/index.js';
import { logger } from '../../../../../logger.js';

/**
 * Control lease for the shared browser runtime ("take the wheel").
 *
 * While the lease is held by a human, every autonomous browser action must
 * fail closed — including screenshots and other read-only actions. The lease
 * is a single JSON document on disk so that the human takeover is visible to
 * every process and lane that reuses the Playwright runtime.
 *
 * The lease supports a configurable TTL for human holders. When a human holds
 * the lease, a timer starts. Any human activity (mouse, keyboard, frame) resets
 * the timer. If the timer expires without activity, the lease automatically
 * transitions to a neutral state (holder: null) — it NEVER reverts to the agent
 * automatically. The next human must explicitly acquire the lease again.
 */

/** Who may currently drive the browser runtime. */
export type BrowserLeaseHolder = 'human' | 'agent';

/** On-disk lease document (Zod-validated at every read). */
const browserLeaseStateSchema = z.object({
    holder: z.enum(['human', 'agent']).nullable(),
    epoch: z.number().int().nonnegative(),
    updatedAt: z.string().min(1),
    reason: z.string().min(1).optional(),
});

export type BrowserLeaseState = z.infer<typeof browserLeaseStateSchema>;

/** Constructor options (Zod-validated boundary). */
const browserLeaseOptionsSchema = z.object({
    leasePath: z.string().min(1).optional(),
    onTransition: z.custom<((snapshot: BrowserLeaseTransitionSnapshot) => void)>((val) => typeof val === 'function' || val === undefined).optional(),
    /** TTL in milliseconds for human-held leases. Default: 5 minutes. Activity resets the timer. */
    humanLeaseTtlMs: z.number().int().positive().default(5 * 60 * 1000).optional(),
});

export type BrowserControlLeaseOptions = z.infer<typeof browserLeaseOptionsSchema>;

/** Corruption-free snapshot of the lease. A missing lease is `holder: null, epoch: 0`. */
export type BrowserLeaseStatus = {
    holder: BrowserLeaseHolder | null;
    epoch: number;
};

/**
 * Snapshot broadcast on every successful lease transition. `holder: null`
 * means the lease returned to the free state (the on-disk document is
 * removed, so the epoch restarts at 0 on the next acquisition).
 */
export type BrowserLeaseTransitionSnapshot = {
    holder: BrowserLeaseHolder | null;
    epoch: number;
    reason: string | null;
};

/** Runtime parameters for the lease APIs (Zod-validated boundary). */
const leaseHolderSchema = z.enum(['human', 'agent']);
const leaseReasonSchema = z.string().min(1).optional();

/** Thrown when a human holds the lease and an autonomous action is attempted. */
export class LeaseHeldByHumanError extends Error {
    public readonly code = 'HUMAN_HAS_CONTROL';
    public readonly leaseEpoch: number;
    public readonly leaseReason: string | null;

    constructor(leaseEpoch: number, leaseReason?: string) {
        super(
            `human_has_control: the human operator holds the browser control lease (epoch ${leaseEpoch})` +
                (leaseReason ? `: ${leaseReason}` : '.'),
        );
        this.name = 'LeaseHeldByHumanError';
        this.leaseEpoch = leaseEpoch;
        this.leaseReason = leaseReason ?? null;
    }
}

/** Thrown when an agent holds the lease and a human-side action is attempted. */
export class LeaseHeldByAgentError extends Error {
    public readonly code = 'AGENT_HAS_CONTROL';
    public readonly leaseEpoch: number;
    public readonly leaseReason: string | null;

    constructor(leaseEpoch: number, leaseReason?: string) {
        super(
            `agent_has_control: the autonomous agent holds the browser control lease (epoch ${leaseEpoch})` +
                (leaseReason ? `: ${leaseReason}` : '.'),
        );
        this.name = 'LeaseHeldByAgentError';
        this.leaseEpoch = leaseEpoch;
        this.leaseReason = leaseReason ?? null;
    }
}

/**
 * Thrown when the lease file exists but cannot be parsed into a valid lease
 * document. Corrupt state is never resolved to "the agent may proceed": both
 * `status()` and `assertAgentMayAct()` fail closed with this error.
 */
export class BrowserLeaseCorruptError extends Error {
    public readonly code = 'BROWSER_LEASE_CORRUPT';
    public readonly leasePath: string;
    public readonly rawExcerpt: string;

    constructor(leasePath: string, rawExcerpt: string) {
        const excerpt = rawExcerpt.length > 200 ? `${rawExcerpt.slice(0, 200)}…` : rawExcerpt;
        super(
            `browser_lease_corrupt: the browser control lease file at ${leasePath} exists but is not a valid lease document; failing closed. Raw excerpt: ${excerpt}`,
        );
        this.name = 'BrowserLeaseCorruptError';
        this.leasePath = leasePath;
        this.rawExcerpt = excerpt;
    }
}

/** Internal read result: distinguishes "missing" from "present but corrupt". */
type LeaseRead =
    | { kind: 'missing' }
    | { kind: 'held'; state: BrowserLeaseState }
    | { kind: 'corrupt'; raw: string };

/**
 * Process-wide transition listeners: every BrowserControlLease instance in
 * this process shares one on-disk document, so a transition made through
 * ANY instance (the Playwright tool's shared lease, the companion command's
 * fallback instance, a test lease) must reach the same observers — the same
 * event-sink pattern the plane's lanes use. Transitions made by another
 * process are observed by reading, not by callback.
 */
const transitionListeners: Array<(snapshot: BrowserLeaseTransitionSnapshot) => void> = [];
const warnedListeners = new WeakSet<(snapshot: BrowserLeaseTransitionSnapshot) => void>();

export class BrowserControlLease {
    private readonly customLeasePath: string | null;
    private readonly humanLeaseTtlMs: number;
    private ttlTimer: ReturnType<typeof setTimeout> | null = null;
    private readonly now: () => number;

    /**
     * Optional per-instance transition sink. Invoked (failure-isolated,
     * warn-once) after every successful transition of THIS instance. The
     * class-level registry covers transitions from other instances.
     */
    public readonly onTransition?: (snapshot: BrowserLeaseTransitionSnapshot) => void;

    /** Register a process-wide transition listener. Returns the unsubscribe. */
    public static addTransitionListener(
        listener: (snapshot: BrowserLeaseTransitionSnapshot) => void,
    ): () => void {
        transitionListeners.push(listener);
        return () => {
            const index = transitionListeners.indexOf(listener);
            if (index >= 0) {
                transitionListeners.splice(index, 1);
            }
        };
    }

    public constructor(options?: BrowserControlLeaseOptions) {
        const parsed = browserLeaseOptionsSchema.parse(options ?? {});
        this.customLeasePath = parsed.leasePath ?? null;
        this.onTransition = parsed.onTransition;
        this.humanLeaseTtlMs = parsed.humanLeaseTtlMs ?? 5 * 60 * 1000; // Default 5 minutes
        this.now = () => Date.now();
    }

    /** Default lease location: `<ZAVORTH_HOME>/data/runtime/companion/browser-lease.json` (or under cwd when unset). */
    public static defaultLeasePath(): string {
        return resolveZavorthDataDir(process.cwd(), 'runtime', 'companion', 'browser-lease.json');
    }

    /**
     * Atomically acquire the lease for `holder`.
     *
     * - Free lease → exclusive creation via `fs.openSync(path, 'wx')` (O_EXCL),
     *   so only one concurrent acquirer can ever win the free→held transition.
     * - Same holder → refresh (epoch incremented, timestamp updated).
     * - Different holder → returns `false` (acquisition refused).
     * - Corrupt lease file → the agent fails closed (acquisition refused and
     *   logged): a crash or corruption while the human holds control must
     *   never hand control back to the agent through an unreadable document.
     *   An explicit human acquisition re-establishes a valid lease
     *   (fail-open), mirroring the recovery semantics of {@link humanTakeover}.
     *
     * Every successful acquisition increments the epoch.
     */
    public acquire(holder: BrowserLeaseHolder, reason?: string): boolean {
        const target = leaseHolderSchema.parse(holder);
        const leaseReason = leaseReasonSchema.parse(reason || undefined);
        const leasePath = this.resolveLeasePath();

        const read = this.readLease(leasePath);
        if (read.kind === 'held' && read.state.holder !== null && read.state.holder !== target) {
            logger.warn(
                `[BrowserControlLease] acquisition by '${target}' refused: lease is held by '${read.state.holder}' (epoch ${read.state.epoch}) at ${leasePath}`,
            );
            return false;
        }
        // Fail-closed corrupt-lease policy for the agent: only an explicit
        // human acquisition (or humanTakeover) may re-establish a valid lease
        // over a corrupt document.
        if (read.kind === 'corrupt' && target === 'agent') {
            logger.warn(
                `[BrowserControlLease] acquisition by 'agent' refused: lease file at ${leasePath} is corrupt; failing closed. An explicit human acquisition or takeover is required to re-establish a valid lease.`,
            );
            return false;
        }

        fs.mkdirSync(path.dirname(leasePath), { recursive: true });
        const nextEpoch = read.kind === 'held' ? read.state.epoch + 1 : 1;
        const state: BrowserLeaseState = browserLeaseStateSchema.parse({
            holder: target,
            epoch: nextEpoch,
            updatedAt: new Date().toISOString(),
            reason: leaseReason,
        });

        if (read.kind === 'missing') {
            try {
                this.writeExclusive(leasePath, state);
            } catch (error: unknown) {
                if (!isFileExistsError(error)) {
                    throw error;
                }
                // Another process won the free→held transition between our read and
                // the exclusive create. Re-evaluate exactly once against fresh state.
                const concurrent = this.readLease(leasePath);
                if (concurrent.kind !== 'held' || (concurrent.state.holder !== null && concurrent.state.holder !== target)) {
                    const currentHolder = concurrent.kind === 'held' ? concurrent.state.holder : null;
                    logger.warn(
                        `[BrowserControlLease] acquisition by '${target}' lost the exclusive create race; current holder: ${currentHolder ?? 'unknown'} at ${leasePath}`,
                    );
                    return false;
                }
                this.replaceAtomically(leasePath, {
                    ...state,
                    epoch: concurrent.state.epoch + 1,
                });
            }
        } else {
            // Same-holder refresh, or an explicit human acquisition over a
            // corrupt document (the only fail-open recovery path — agent
            // acquisition over corruption was already refused above).
            // Pre-rename re-check: refuse if a different holder established a valid lease meanwhile.
            const recheck = this.readLease(leasePath);
            if (recheck.kind === 'held' && recheck.state.holder !== null && recheck.state.holder !== target) {
                logger.warn(
                    `[BrowserControlLease] acquisition by '${target}' refused after re-check: lease is held by '${recheck.state.holder}' (epoch ${recheck.state.epoch}) at ${leasePath}`,
                );
                return false;
            }
            if (recheck.kind === 'corrupt' && target === 'agent') {
                logger.warn(
                    `[BrowserControlLease] acquisition by 'agent' refused after re-check: lease file at ${leasePath} is corrupt; failing closed.`,
                );
                return false;
            }
            this.replaceAtomically(leasePath, state);
        }

        logger.info(
            `[BrowserControlLease] lease acquired by '${target}' (epoch ${state.epoch}) at ${leasePath}`,
        );
        this.notifyTransition({ holder: target, epoch: state.epoch, reason: leaseReason ?? null });
        // Manage TTL timer based on new holder
        if (target === 'human') {
            this.startTtlTimer();
        } else {
            this.clearTtlTimer();
        }
        return true;
    }

    /**
     * Release the lease, but only when `holder` matches the current holder.
     * Never throws on mismatch — the attempt is audit-logged and `false` is
     * returned. A missing or corrupt lease cannot be verified, so the release
     * also fails closed (returns `false`).
     */
    public release(holder: BrowserLeaseHolder): boolean {
        const target = leaseHolderSchema.parse(holder);
        const leasePath = this.resolveLeasePath();
        const read = this.readLease(leasePath);

        if (read.kind === 'corrupt') {
            logger.warn(
                `[BrowserControlLease] release by '${target}' refused: lease file at ${leasePath} is corrupt and the holder cannot be verified`,
            );
            return false;
        }
        if (read.kind === 'missing') {
            logger.warn(
                `[BrowserControlLease] release by '${target}' refused: no lease is currently held at ${leasePath}`,
            );
            return false;
        }
        if (read.state.holder !== target) {
            logger.warn(
                `[BrowserControlLease] release by '${target}' refused: lease is held by '${read.state.holder}' (epoch ${read.state.epoch}) at ${leasePath}`,
            );
            return false;
        }

        fs.rmSync(leasePath, { force: true });
        this.clearTtlTimer();
        logger.info(
            `[BrowserControlLease] lease released by '${target}' (epoch ${read.state.epoch}) at ${leasePath}`,
        );
        // A released lease is a free lease: the document is gone, so the next
        // acquisition restarts the epoch at 1.
        this.notifyTransition({ holder: null, epoch: 0, reason: null });
        return true;
    }

    /**
     * Explicit human preemption: the operator's direct command always wins,
     * whatever the lease currently says (free, agent-held, human-held, or
     * corrupt). Corrupt state is re-established by the takeover, mirroring
     * the fail-open-for-acquisition rule in {@link acquire}. The epoch always
     * increments so stale in-flight readers observably lose the race.
     */
    public humanTakeover(reason?: string): BrowserLeaseStatus {
        const leaseReason = leaseReasonSchema.parse(reason || undefined);
        const leasePath = this.resolveLeasePath();
        const read = this.readLease(leasePath);
        const previousHolder = read.kind === 'held' ? read.state.holder : null;
        const previousEpoch = read.kind === 'held' ? read.state.epoch : 0;
        const state: BrowserLeaseState = browserLeaseStateSchema.parse({
            holder: 'human',
            epoch: previousEpoch + 1,
            updatedAt: new Date().toISOString(),
            reason: leaseReason,
        });
        fs.mkdirSync(path.dirname(leasePath), { recursive: true });
        this.replaceAtomically(leasePath, state);
        logger.info(
            `[BrowserControlLease] human takeover: holder '${previousHolder ?? 'none'}' (epoch ${previousEpoch}) ` +
                `preempted by the operator (new epoch ${state.epoch}) at ${leasePath}`,
        );
        this.notifyTransition({ holder: 'human', epoch: state.epoch, reason: leaseReason ?? null });
        // Start TTL timer for human holder
        this.startTtlTimer();
        return { holder: 'human', epoch: state.epoch };
    }

    /**
     * Current lease snapshot. A missing file is a free lease (`holder: null`).
     * A file that exists but cannot be parsed throws {@link BrowserLeaseCorruptError}.
     */
    public status(): BrowserLeaseStatus {
        const leasePath = this.resolveLeasePath();
        const read = this.readLease(leasePath);
        if (read.kind === 'missing') {
            return { holder: null, epoch: 0 };
        }
        if (read.kind === 'corrupt') {
            throw new BrowserLeaseCorruptError(leasePath, read.raw);
        }
        return { holder: read.state.holder, epoch: read.state.epoch };
    }

    /**
     * Status including the holder's reason string (the screen surfaces show
     * it while the lease is held). Same corruption semantics as
     * {@link status}: a corrupt document throws.
     */
    public statusWithReason(): BrowserLeaseTransitionSnapshot {
        const leasePath = this.resolveLeasePath();
        const read = this.readLease(leasePath);
        if (read.kind === 'missing') {
            return { holder: null, epoch: 0, reason: null };
        }
        if (read.kind === 'corrupt') {
            throw new BrowserLeaseCorruptError(leasePath, read.raw);
        }
        return { holder: read.state.holder, epoch: read.state.epoch, reason: read.state.reason ?? null };
    }

    /**
     * Start or reset the TTL timer for human-held leases.
     * Called when a human acquires the lease or when human activity is detected.
     */
    private startTtlTimer(): void {
        this.clearTtlTimer();
        if (this.humanLeaseTtlMs <= 0) return;

        this.ttlTimer = setTimeout(() => {
            try {
                this.handleTtlExpiration();
            } catch (error: unknown) {
                logger.error('[BrowserControlLease] TTL timer callback failed', {
                    error: error instanceof Error ? error.message : String(error),
                    stack: error instanceof Error ? error.stack : undefined,
                });
            }
        }, this.humanLeaseTtlMs);
    }

    /**
     * Clear the TTL timer.
     * Called when lease is released, transferred, or on cleanup.
     */
    private clearTtlTimer(): void {
        if (this.ttlTimer !== null) {
            clearTimeout(this.ttlTimer);
            this.ttlTimer = null;
        }
    }

    /**
     * Reset the TTL timer on human activity (mouse, keyboard, frame).
     * Called by the screen service when human input is detected.
     */
    public resetTtlOnActivity(): void {
        const status = this.status();
        if (status.holder === 'human') {
            this.startTtlTimer();
        }
    }

    /**
     * Handle TTL expiration: transition to neutral state (holder: null).
     * NEVER reverts to agent automatically — requires explicit human action.
     */
    private handleTtlExpiration(): void {
        const leasePath = this.resolveLeasePath();
        const read = this.readLease(leasePath);

        if (read.kind === 'held' && read.state.holder === 'human') {
            const previousEpoch = read.state.epoch;
            const state: BrowserLeaseState = browserLeaseStateSchema.parse({
                holder: null,
                epoch: previousEpoch + 1,
                updatedAt: new Date().toISOString(),
                reason: 'human_lease_ttl_expired',
            });

            fs.writeFileSync(leasePath, JSON.stringify(state, null, 2), 'utf8');
            logger.info(
                `[BrowserControlLease] human lease expired (epoch ${previousEpoch}) — transitioned to neutral state at ${leasePath}`,
            );
            this.notifyTransition({ holder: null, epoch: previousEpoch + 1, reason: 'human_lease_ttl_expired' });
        }
    }

    /**
     * Clean up timers on shutdown.
     */
    public dispose(): void {
        this.clearTtlTimer();
    }

    /**
     * Fan out one transition to the instance callback and every process-wide
     * listener. Failure-isolated and warn-once per listener: a broken
     * subscriber must never wedge a lease transition.
     */
    private notifyTransition(snapshot: BrowserLeaseTransitionSnapshot): void {
        const invoke = (listener: (snap: BrowserLeaseTransitionSnapshot) => void): void => {
            try {
                listener(snapshot);
            } catch (error: unknown) {
                if (!warnedListeners.has(listener)) {
                    warnedListeners.add(listener);
                    logger.warn(
                        `[BrowserControlLease] lease transition listener failed (further failures for this listener are silent): ` +
                        `${error instanceof Error ? error.message : String(error)}`,
                    );
                }
            }
        };

        if (this.onTransition) {
            invoke(this.onTransition);
        }
        for (const listener of [...transitionListeners]) {
            invoke(listener);
        }
    }

    /**
     * Fail-closed gate for autonomous browser actions. Throws
     * {@link LeaseHeldByHumanError} while a human holds the lease, and
     * {@link BrowserLeaseCorruptError} when the lease state is corrupt —
     * corrupt state is never resolved to "the agent may proceed".
     */
    public assertAgentMayAct(): void {
        const leasePath = this.resolveLeasePath();
        const read = this.readLease(leasePath);
        if (read.kind === 'corrupt') {
            throw new BrowserLeaseCorruptError(leasePath, read.raw);
        }
        if (read.kind === 'held' && read.state.holder === 'human') {
            throw new LeaseHeldByHumanError(read.state.epoch, read.state.reason);
        }
    }

    /**
     * Symmetric gate for human-side tooling: throws {@link LeaseHeldByAgentError}
     * while the agent holds the lease, and {@link BrowserLeaseCorruptError} when
     * the lease state is corrupt.
     */
    public assertHumanMayAct(): void {
        const leasePath = this.resolveLeasePath();
        const read = this.readLease(leasePath);
        if (read.kind === 'corrupt') {
            throw new BrowserLeaseCorruptError(leasePath, read.raw);
        }
        if (read.kind === 'held' && read.state.holder === 'agent') {
            throw new LeaseHeldByAgentError(read.state.epoch, read.state.reason);
        }
    }

    private resolveLeasePath(): string {
        return this.customLeasePath ?? BrowserControlLease.defaultLeasePath();
    }

    private readLease(leasePath: string): LeaseRead {
        let raw: string;
        try {
            raw = fs.readFileSync(leasePath, 'utf8');
        } catch (error: unknown) {
            if (isMissingFileError(error)) {
                return { kind: 'missing' };
            }
            throw error;
        }

        let parsedJson: unknown;
        try {
            parsedJson = JSON.parse(raw);
        } catch {
            return { kind: 'corrupt', raw };
        }

        const parsed = browserLeaseStateSchema.safeParse(parsedJson);
        if (!parsed.success) {
            return { kind: 'corrupt', raw };
        }
        return { kind: 'held', state: parsed.data };
    }

    /** Exclusive (O_EXCL) creation — the only writer allowed for a free lease. */
    private writeExclusive(leasePath: string, state: BrowserLeaseState): void {
        const fd = fs.openSync(leasePath, 'wx');
        try {
            fs.writeFileSync(fd, JSON.stringify(state, null, 2), 'utf8');
        } finally {
            fs.closeSync(fd);
        }
    }

    /** Atomic replace via temp file + rename (same directory, single filesystem). */
    private replaceAtomically(leasePath: string, state: BrowserLeaseState): void {
        const tempPath = `${leasePath}.${process.pid}.${Date.now()}.tmp`;
        fs.writeFileSync(tempPath, JSON.stringify(state, null, 2), 'utf8');
        try {
            fs.renameSync(tempPath, leasePath);
        } catch (error: unknown) {
            fs.rmSync(tempPath, { force: true });
            throw error;
        }
    }
}

function isMissingFileError(error: unknown): boolean {
    return (error as NodeJS.ErrnoException | undefined)?.code === 'ENOENT';
}

function isFileExistsError(error: unknown): boolean {
    return (error as NodeJS.ErrnoException | undefined)?.code === 'EEXIST';
}
