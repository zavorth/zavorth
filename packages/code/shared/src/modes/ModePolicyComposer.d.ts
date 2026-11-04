/**
 * ModePolicyComposer — computes the EffectiveMode (PLAN §10.2).
 *
 * Every policy contributes a ceiling and optional denies; the composer takes
 * the intersection. It never falls back to defaults and never widens a deny.
 * If a spec's own ceiling exceeds the user's authority, composition fails with
 * PERMISSION_CEILING — a spec claiming more than its user can ever hold is a
 * spec bug, not something to silently clamp.
 */
import { type ModeSpec } from './ModeSpec.js';
import type { EffectiveMode } from './EffectiveMode.js';
import { type SecurityTier } from './SecurityTier.js';
export interface UserAuthority {
    /** The highest tier this user may ever hold. */
    readonly ceiling: SecurityTier;
}
export interface WorkspacePolicy {
    /** Workspace-level ceiling (e.g. an untrusted workspace caps at read-only). */
    readonly ceiling?: SecurityTier;
    readonly deny?: readonly string[];
}
export interface SandboxPolicy {
    /** What the isolation boundary allows (e.g. wasm sandbox: no network). */
    readonly ceiling?: SecurityTier;
    readonly deny?: readonly string[];
    readonly allowNetwork?: boolean;
}
export interface ApprovalPolicy {
    /** Approval flow ceiling (pending approvals cap the tier until granted). */
    readonly ceiling?: SecurityTier;
}
export interface ComposeInput {
    readonly spec: ModeSpec;
    readonly userAuthority: UserAuthority;
    readonly workspace?: WorkspacePolicy;
    readonly sandbox?: SandboxPolicy;
    readonly approval?: ApprovalPolicy;
}
export declare class ModePolicyComposer {
    compose(input: ComposeInput): EffectiveMode;
}
//# sourceMappingURL=ModePolicyComposer.d.ts.map