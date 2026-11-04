import { type ModeSpec } from './ModeSpec.js';
import { type SecurityTier } from './SecurityTier.js';
/** Parse raw input against the strict schema. Unknown fields are rejected. */
export declare function parseModeSpec(input: unknown): ModeSpec;
/**
 * Compose `child` over its direct `parent` (§8.6): the child copies the
 * baseline and overrides declaratively, but can never raise the security
 * ceiling, weaken the approval policy, or remove a safety deny.
 */
export declare function composeWithParent(child: ModeSpec, parent: ModeSpec): ModeSpec;
export interface SpecLookup {
    /** Returns the composed spec for an id, or undefined when absent. */
    get(id: string): ModeSpec | undefined;
}
/**
 * Resolve the full `extends` chain and validate the composed result.
 * Cycles throw; missing parents throw; the composed spec must satisfy every
 * semantic rule (§8.3).
 */
export declare function resolveSpecChain(spec: ModeSpec, lookup: SpecLookup): ModeSpec;
export interface ValidationContext {
    /** Core specs are registered by code; custom sources have extra duties. */
    allowCoreRegistration: boolean;
    lookup: SpecLookup;
    /** Authority ceiling of the creator — custom specs may never exceed it. */
    creatorCeiling?: SecurityTier;
    /**
     * Handoff targets may be registered after the mode itself (the three native
     * modes hand off to each other). When false, target existence is deferred to
     * resolution time; when true, dangling targets fail here.
     */
    checkHandoffTargets?: boolean;
}
/**
 * Semantic validation of a (composed) spec — PLAN §8.3 rules.
 * Throws the first violation; registration is all-or-nothing.
 */
export declare function validateSpec(spec: ModeSpec, ctx: ValidationContext): void;
//# sourceMappingURL=ModeSpecValidator.d.ts.map