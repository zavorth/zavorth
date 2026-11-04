/**
 * ModeSwitchService — the ONLY path that changes a session's mode
 * (PLAN §12, NAMING §3).
 *
 * Every surface sends ModeCommands here; none of them mutates mode state.
 * Switches validate fail-closed, escalate through pending approval, stage,
 * and commit at the turn boundary (§12.5). Optimistic concurrency guards
 * concurrent requests (§12.6) and the idempotency key absorbs duplicates.
 */
import { ModeErrorCode, ModeSpecError } from './ModeSpec.js';
import { TIER_RANK } from './SecurityTier.js';
export const DEFAULT_APPROVAL_TTL_MS = 10 * 60 * 1000;
/** Max switches per session per window (§22 Phase 4 rate limit). */
const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const RATE_LIMIT_MAX_PER_WINDOW = 5;
export class ModeSwitchService {
    resolver;
    composer;
    bus;
    store;
    policies;
    approvalSubmitter;
    requestCounter = 0;
    requests = new Map();
    idempotent = new Map();
    /** Sessions this service has written to — expiry and scans iterate this. */
    sessions = new Set();
    /** Rate limit: recent switch timestamps per session. */
    recentSwitches = new Map();
    constructor(deps) {
        this.resolver = deps.resolver;
        this.composer = deps.composer;
        this.bus = deps.bus;
        this.store = deps.store;
        this.policies = deps.policies;
        this.approvalSubmitter = deps.approvalSubmitter;
    }
    /** First binding — no transition rules, publishes activation. */
    activate(sessionId, modeId, options = { actor: 'system' }) {
        if (this.store.get(sessionId)) {
            throw new ModeSpecError(ModeErrorCode.InvalidSpec, `session "${sessionId}" already has an active mode`);
        }
        const spec = this.resolver.resolve(modeId, options.pinnedVersion);
        const sessionPolicies = this.policies.policiesFor(sessionId);
        const effective = this.composer.compose({
            spec,
            userAuthority: sessionPolicies.userAuthority,
            workspace: sessionPolicies.workspace,
            sandbox: sessionPolicies.sandbox,
            approval: sessionPolicies.approval,
        });
        const state = {
            sessionId,
            currentMode: spec.id,
            currentVersion: options.pinnedVersion ?? spec.version,
            effective,
            pendingSwitch: null,
            version: 1,
        };
        this.sessions.add(sessionId);
        this.store.put(sessionId, state);
        this.bus.publish('mode.activated', sessionId, { modeId: spec.id, version: state.version });
        this.bus.publish('mode.changed', sessionId, { from: null, to: spec.id, actor: options.actor, reason: options.reason });
        this.bus.publish('mode.effective_changed', sessionId, { effective });
        return state;
    }
    /**
     * Request a switch. Outcome is pending-approval, staged, or committed —
     * never a silent mutation: the actual change lands at the turn boundary.
     */
    async requestSwitch(command) {
        // Rate limit (§22 Phase 4): pure throttle — fires before any other check.
        const now = Date.now();
        const recent = (this.recentSwitches.get(command.sessionId) ?? []).filter((ts) => now - ts < RATE_LIMIT_WINDOW_MS);
        if (recent.length >= RATE_LIMIT_MAX_PER_WINDOW) {
            throw new ModeSpecError(ModeErrorCode.InvalidSpec, `session "${command.sessionId}" exceeded the rate limit (${RATE_LIMIT_MAX_PER_WINDOW} switches per ${RATE_LIMIT_WINDOW_MS / 1000}s)`);
        }
        recent.push(now);
        this.recentSwitches.set(command.sessionId, recent);
        this.sweepExpired(command.sessionId);
        const state = this.requireState(command.sessionId);
        if (command.expectedVersion !== state.version) {
            throw new ModeSpecError(ModeErrorCode.VersionConflict, `session "${command.sessionId}" is at state version ${state.version}, command expected ${command.expectedVersion}`);
        }
        // Idempotency: the same key replays the same answer (§12.6).
        const key = `${command.sessionId}:${command.idempotencyKey}`;
        const replay = this.idempotent.get(key);
        if (replay)
            return replay;
        // One switch at a time per session (§12.6).
        if (state.pendingSwitch) {
            throw new ModeSpecError(ModeErrorCode.PendingAtTurnBoundary, `session "${command.sessionId}" already has a switch pending at the turn boundary ("${state.pendingSwitch.target}")`);
        }
        const targetSpec = this.resolver.resolve(command.targetModeId, command.pinnedVersion);
        const currentSpec = this.resolver.resolve(state.currentMode, state.currentVersion);
        const sessionPolicies = this.policies.policiesFor(command.sessionId);
        // Transition must follow the current mode's declared handoff.
        if (!currentSpec.handoff.allowedTargets.includes(targetSpec.id)) {
            throw new ModeSpecError(ModeErrorCode.TransitionNotAllowed, `"${currentSpec.id}" cannot hand off to "${targetSpec.id}" (allowed: ${currentSpec.handoff.allowedTargets.join(', ') || 'none'})`);
        }
        const targetEffective = this.composer.compose({
            spec: targetSpec,
            userAuthority: sessionPolicies.userAuthority,
            workspace: sessionPolicies.workspace,
            sandbox: sessionPolicies.sandbox,
            approval: sessionPolicies.approval,
        });
        const escalation = state.effective !== null && TIER_RANK[targetEffective.tier] > TIER_RANK[state.effective.tier];
        // Automatic switches never escalate and require an auto edge (§12.3).
        if (command.auto && (!currentSpec.handoff.auto || escalation)) {
            throw new ModeSpecError(ModeErrorCode.TransitionNotAllowed, `automatic switch to "${targetSpec.id}" requires handoff.auto and no privilege increase`);
        }
        // §10.3: switching to more privilege needs approval; a mode may also
        // require approval for every handoff it allows.
        const approvalRequired = escalation || currentSpec.handoff.requiresApproval;
        const requestId = `msr_${++this.requestCounter}`;
        const ttl = sessionPolicies.approvalTtlMs ?? DEFAULT_APPROVAL_TTL_MS;
        const staged = {
            requestId,
            sessionId: command.sessionId,
            target: targetSpec.id,
            pinnedVersion: command.pinnedVersion,
            requestedBy: command.requestedBy,
            reason: command.reason,
            approvalRequired,
            approved: false,
            expiresAt: new Date(Date.now() + ttl).toISOString(),
        };
        this.requests.set(requestId, staged);
        const pendingView = this.pendingView(staged);
        const nextState = { ...state, pendingSwitch: pendingView };
        this.store.put(command.sessionId, nextState);
        this.bus.publish('mode.switch.requested', command.sessionId, {
            requestId,
            from: state.currentMode,
            to: staged.target,
            requestedBy: staged.requestedBy,
            reason: staged.reason,
        });
        if (approvalRequired) {
            const fromTier = state.effective?.tier ?? 'read-only';
            const toTier = targetEffective.tier;
            // The approval submitter (when bound to a central approval system) takes
            // part in the parking transaction: if submission fails, the request is
            // rolled back and the error propagates — never a half-registered pending.
            if (this.approvalSubmitter) {
                try {
                    await this.approvalSubmitter(pendingView, {
                        sessionId: command.sessionId,
                        from: state.currentMode,
                        to: staged.target,
                        fromTier,
                        toTier,
                    });
                }
                catch (error) {
                    this.requests.delete(requestId);
                    this.clearPending(command.sessionId, nextState);
                    throw error;
                }
            }
            this.bus.publish('mode.switch.pending', command.sessionId, {
                requestId,
                from: state.currentMode,
                to: staged.target,
                approvalRequired: true,
                expiresAt: staged.expiresAt,
                fromTier,
                toTier,
            });
        }
        const result = {
            status: approvalRequired ? 'pending' : 'staged',
            requestId,
            target: staged.target,
            approvalRequired,
            code: approvalRequired ? 'APPROVAL_REQUIRED' : undefined,
            state: nextState,
        };
        this.idempotent.set(key, result);
        return result;
    }
    /** Resolve a pending approval — approve stages, reject cancels (§14.2). */
    decide(requestId, decision) {
        const staged = this.requests.get(requestId);
        if (!staged || !staged.approvalRequired) {
            throw new ModeSpecError(ModeErrorCode.InvalidSpec, `no pending approval "${requestId}"`);
        }
        this.sweepExpired(staged.sessionId);
        const state = this.requireState(staged.sessionId);
        if (!state.pendingSwitch || state.pendingSwitch.requestId !== requestId) {
            throw new ModeSpecError(ModeErrorCode.InvalidSpec, `approval "${requestId}" no longer pending`);
        }
        if (!decision.approved) {
            this.clearPending(staged.sessionId, state);
            this.requests.delete(requestId);
            this.bus.publish('mode.switch.rejected', staged.sessionId, { requestId, to: staged.target, actor: decision.actor });
            return {
                status: 'rejected',
                requestId,
                target: staged.target,
                approvalRequired: true,
                code: undefined,
                state: this.requireState(staged.sessionId),
            };
        }
        staged.approved = true;
        const approvedState = { ...state, pendingSwitch: { ...state.pendingSwitch, approved: true } };
        this.store.put(staged.sessionId, approvedState);
        this.bus.publish('mode.switch.approved', staged.sessionId, { requestId, to: staged.target, actor: decision.actor });
        return {
            status: 'staged',
            requestId,
            target: staged.target,
            approvalRequired: true,
            code: undefined,
            state: approvedState,
        };
    }
    /** Cancel a staged/pending switch. */
    cancel(sessionId, actor) {
        this.sweepExpired(sessionId);
        const state = this.requireState(sessionId);
        const pending = state.pendingSwitch;
        if (!pending) {
            throw new ModeSpecError(ModeErrorCode.InvalidSpec, `session "${sessionId}" has no pending switch`);
        }
        this.requests.delete(pending.requestId);
        this.clearPending(sessionId, state);
        this.bus.publish('mode.switch.cancelled', sessionId, { requestId: pending.requestId, to: pending.target, actor });
        return {
            status: 'cancelled',
            requestId: pending.requestId,
            target: pending.target,
            approvalRequired: pending.approvalRequired,
            code: undefined,
            state: this.requireState(sessionId),
        };
    }
    /**
     * Commit the staged switch — called by the runtime at the turn boundary
     * (§12.5). Idempotent: nothing staged, nothing happens.
     */
    applyPendingAtTurnBoundary(sessionId) {
        this.sweepExpired(sessionId);
        const state = this.requireState(sessionId);
        const pending = state.pendingSwitch;
        if (!pending)
            return state;
        if (pending.approvalRequired && !pending.approved)
            return state;
        // Fail closed: the target must still resolve at commit time.
        const spec = this.resolver.resolve(pending.target, this.requests.get(pending.requestId)?.pinnedVersion);
        const sessionPolicies = this.policies.policiesFor(sessionId);
        const effective = this.composer.compose({
            spec,
            userAuthority: sessionPolicies.userAuthority,
            workspace: sessionPolicies.workspace,
            sandbox: sessionPolicies.sandbox,
            approval: sessionPolicies.approval,
        });
        const from = state.currentMode;
        const staged = this.requests.get(pending.requestId);
        this.requests.delete(pending.requestId);
        const next = {
            sessionId,
            currentMode: spec.id,
            currentVersion: staged?.pinnedVersion ?? spec.version,
            effective,
            pendingSwitch: null,
            version: state.version + 1,
        };
        this.store.put(sessionId, next);
        this.bus.publish('mode.changed', sessionId, {
            from,
            to: spec.id,
            actor: staged?.requestedBy ?? 'unknown',
            reason: staged?.reason,
        });
        this.bus.publish('mode.effective_changed', sessionId, { effective });
        return next;
    }
    getState(sessionId) {
        this.sweepExpired(sessionId);
        return this.requireState(sessionId);
    }
    /**
     * Expire stale pending approvals (§12.7 APPROVAL_TIMEOUT — no switch).
     * Hosts may sweep everything; every service call also sweeps its own
     * session lazily, so expiry is observed without any timer dependency.
     */
    expireApprovals(now = new Date()) {
        let expired = 0;
        for (const sessionId of [...this.sessions]) {
            expired += this.sweepExpired(sessionId, now);
        }
        return expired;
    }
    sweepExpired(sessionId, now = new Date()) {
        const state = this.store.get(sessionId);
        if (!state)
            return 0;
        const pending = state.pendingSwitch;
        if (!pending || !pending.approvalRequired || pending.approved)
            return 0;
        if (Date.parse(pending.expiresAt) > now.getTime())
            return 0;
        this.requests.delete(pending.requestId);
        this.clearPending(sessionId, state);
        return 1;
    }
    clearPending(sessionId, state) {
        this.store.put(sessionId, { ...state, pendingSwitch: null });
    }
    pendingView(staged) {
        return {
            requestId: staged.requestId,
            target: staged.target,
            requestedBy: staged.requestedBy,
            reason: staged.reason,
            approvalRequired: staged.approvalRequired,
            approved: staged.approved,
            expiresAt: staged.expiresAt,
        };
    }
    requireState(sessionId) {
        const state = this.store.get(sessionId);
        if (!state) {
            throw new ModeSpecError(ModeErrorCode.InvalidSpec, `session "${sessionId}" has no active mode — activate first`);
        }
        return state;
    }
}
//# sourceMappingURL=ModeSwitchService.js.map