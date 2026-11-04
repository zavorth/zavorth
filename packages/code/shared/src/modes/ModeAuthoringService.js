/**
 * ModeAuthoringService — custom modes by natural language (PLAN §13).
 *
 * The LLM sits at the CENTER and the domain stays provider-agnostic: the host
 * injects a ModeAuthoringPort (any model, any gateway), the service feeds it
 * the live catalog and the creator's authority, and the model answers with a
 * ModeSpec-shaped draft plus a plain-language preview IN THE LANGUAGE OF THE
 * REQUEST — no hardcoded strings, no forced vocabulary. The domain then does
 * what it always does: validate fail-closed, require approval for anything
 * that can write or execute, register versioned, publish events.
 *
 * Agent-facing methods use the canonical tool names (ADR-MODES-010):
 * create_draft, validate_draft, activate_draft, rollback.
 */
import { ModeErrorCode, ModeSpecError } from './ModeSpec.js';
import { parseModeSpec, resolveSpecChain, validateSpec } from './ModeSpecValidator.js';
import { buildModeRecord } from './ModeRepository.js';
import { modeView } from './ModeState.js';
const AUTHORING_RATE_WINDOW_MS = 60_000;
const AUTHORING_RATE_MAX = 3;
export class ModeAuthoringService {
    deps;
    drafts = new Map();
    draftCounter = 0;
    /** Activation proposals pending centrally: proposalId -> draft + ceiling. */
    activations = new Map();
    recentDrafts = new Map();
    constructor(deps) {
        this.deps = deps;
    }
    /** mode.create_draft — draft a custom mode from natural language. */
    /** Rate limit: max drafts per creator per window. */
    checkAuthoringRate(requestedBy) {
        const now = Date.now();
        const recent = (this.recentDrafts.get(requestedBy) ?? []).filter((ts) => now - ts < AUTHORING_RATE_WINDOW_MS);
        if (recent.length >= AUTHORING_RATE_MAX) {
            throw new ModeSpecError(ModeErrorCode.InvalidSpec, `creator "${requestedBy}" exceeded the authoring rate limit (${AUTHORING_RATE_MAX} drafts per ${AUTHORING_RATE_WINDOW_MS / 1000}s)`);
        }
        recent.push(now);
        this.recentDrafts.set(requestedBy, recent);
    }
    async create_draft(request, actorCeiling) {
        this.checkAuthoringRate(request.requestedBy);
        const catalog = this.deps.registry.list().map(modeView);
        const result = await this.deps.llm.draftFromRequest(request, catalog, actorCeiling);
        const spec = parseModeSpec({ ...result.spec, status: 'draft' });
        // Drafts must live in the custom namespaces — the model may not mint core.
        if (spec.source === 'core' || spec.id.startsWith('core/')) {
            throw new ModeSpecError(ModeErrorCode.ModeIdConflict, `drafts may never occupy core/* — "${spec.id}" must be user/* or workspace/*`);
        }
        // §13 pipeline: creation VALIDATES. The full semantic chain runs here —
        // extends resolution, capability vocabulary, evals for mutating modes —
        // so an unusable draft fails at creation, not at activation time.
        const lookup = {
            get: (id) => {
                try {
                    return this.deps.registry.getComposed(id);
                }
                catch {
                    return undefined;
                }
            },
        };
        resolveSpecChain(spec, lookup);
        const draftId = `mdraft_${++this.draftCounter}`;
        const stored = {
            draftId,
            spec,
            preview: result.preview,
            requestedBy: request.requestedBy,
            createdAt: new Date().toISOString(),
        };
        this.drafts.set(draftId, stored);
        return { draftId, preview: stored.preview, spec };
    }
    /** mode.validate_draft — full semantic validation, never touching the catalog. */
    validate_draft(draftId, actorCeiling) {
        const draft = this.requireDraft(draftId);
        // Validation runs the same chain registration would — extends resolution
        // against the live registry, capability vocabulary, ceiling rules — but a
        // draft must never enter the catalog, so nothing is registered here.
        const spec = parseModeSpec(draft.spec);
        const lookup = {
            get: (id) => {
                try {
                    return this.deps.registry.getComposed(id);
                }
                catch {
                    return undefined;
                }
            },
        };
        resolveSpecChain(spec, lookup);
        validateSpec(spec, {
            allowCoreRegistration: false,
            creatorCeiling: actorCeiling,
            lookup,
        });
        return { valid: true, spec };
    }
    /** mode.activate_draft — approve (when required), register, persist. */
    async activate_draft(draftId, actor) {
        const draft = this.requireDraft(draftId);
        const spec = { ...draft.spec, status: 'active' };
        const mutating = spec.capabilities.allow.some((capability) => capability === 'write_files' || capability === 'execute_commands');
        const approvalRequired = mutating;
        if (approvalRequired) {
            // §10.3: a mode that can write or execute rides the central approval
            // flow before it ever enters the catalog. The creator's ceiling rides
            // with the pending activation — the post-approval commit enforces the
            // SAME authority that requested it, never a defaulted one.
            const proposalId = await this.deps.central.submitProposal({
                subsystemId: 'modes.authoring',
                target: spec.id,
                change: { draftId, capabilities: spec.capabilities.allow },
                rationale: `activate custom mode "${spec.id}" (writes/executes)`,
                expectedOutcome: `mode "${spec.id}" becomes selectable`,
                riskLevel: spec.security.ceiling === 'privileged' ? 'high' : 'medium',
                proposedBy: draft.requestedBy,
                sessionId: undefined,
            });
            this.activations.set(proposalId, { draftId, ceiling: actor.ceiling });
            return { approvalRequired: true, proposalId, view: null };
        }
        const view = await this.commitActivation(draftId, spec, actor);
        return { approvalRequired: false, proposalId: null, view };
    }
    /** Wire central decisions: an approved activation lands for real. */
    attachActivationApprovals() {
        return this.deps.central.onDecision((decision) => {
            this.dispatchCentralDecision(decision);
        });
    }
    /** Route one central decision to its consumer (mode activation). */
    dispatchCentralDecision(decision) {
        const pending = this.activations.get(decision.proposalId);
        if (!pending)
            return;
        this.activations.delete(decision.proposalId);
        if (!decision.approved)
            return; // rejected: nothing lands, nothing persists
        const draft = this.requireDraft(pending.draftId);
        const spec = { ...draft.spec, status: 'active' };
        void this.commitActivation(pending.draftId, spec, {
            actorId: decision.resolvedBy,
            ceiling: pending.ceiling,
        }).catch((error) => {
            // Fail loud: an approved activation that cannot land is a real
            // failure. The host observes it through onActivationError; without a
            // handler the error rethrows on the microtask queue — never silent.
            if (this.deps.onActivationError) {
                this.deps.onActivationError(error, pending.draftId);
            }
            else {
                queueMicrotask(() => {
                    throw error;
                });
            }
        });
    }
    /**
     * Atomic activation: persist FIRST (a failed save means nothing entered the
     * catalog), then register, then the draft is consumed. The registry emits
     * mode.created on the shared bus; every surface sees the new mode.
     */
    async commitActivation(draftId, spec, actor) {
        if (this.deps.repository) {
            await this.deps.repository.save(buildModeRecord(spec, actor.actorId));
        }
        // Registration validates fail-closed against the creator's ceiling — the
        // mode a user can create can never out-power its creator (§10.4).
        const composed = this.deps.registry.register(spec, { creatorCeiling: actor.ceiling });
        this.drafts.delete(draftId);
        return modeView(composed);
    }
    /** mode.rollback — a new activation pointing at a preserved version (§17.4). */
    async rollback(modeId, toVersion, actor) {
        const target = this.deps.registry.get(modeId, toVersion);
        const latest = this.deps.registry.get(modeId);
        if (target.version === latest.version) {
            throw new ModeSpecError(ModeErrorCode.VersionConflict, `"${modeId}" is already at version ${toVersion}`);
        }
        // Rollback CREATES a new version whose content is the old one — history
        // stays immutable, sessions pinned to old versions keep working.
        const rolledBack = { ...target, version: latest.version + 1 };
        if (this.deps.repository) {
            await this.deps.repository.save(buildModeRecord(rolledBack, actor.actorId));
        }
        const composed = this.deps.registry.register(rolledBack, { creatorCeiling: actor.ceiling });
        this.deps.bus.publish('mode.rollback', '', {
            modeId,
            fromVersion: latest.version,
            toVersion: rolledBack.version,
        });
        return modeView(composed);
    }
    preview(draftId) {
        return this.requireDraft(draftId).preview;
    }
    requireDraft(draftId) {
        const draft = this.drafts.get(draftId);
        if (!draft) {
            throw new ModeSpecError(ModeErrorCode.InvalidSpec, `no such draft "${draftId}"`);
        }
        return draft;
    }
}
//# sourceMappingURL=ModeAuthoringService.js.map