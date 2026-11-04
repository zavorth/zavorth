/**
 * ModeId — canonical mode identifiers (PLAN §8.5, NAMING §1).
 *
 * Format: `<namespace>/<slug>`, slug in ASCII kebab-case. Namespaces:
 *   core/*      — built-in, immutable, shipped by code only
 *   user/*      — created by the user (Phase 3 authoring)
 *   workspace/* — created by the workspace/team
 *   plugin/*    — provided by a plugin (future)
 *
 * A custom mode may `extends` a core mode but must never claim a `core/*` id.
 */
export declare const MODE_NAMESPACES: readonly ["core", "user", "workspace", "plugin"];
export type ModeNamespace = (typeof MODE_NAMESPACES)[number];
export type ModeId = string & {
    readonly __modeId: unique symbol;
};
/** Validate a raw mode id. Throws INVALID_SPEC on any deviation — no fallbacks. */
export declare function parseModeId(raw: string): ModeId;
export declare function modeNamespace(id: ModeId): ModeNamespace;
export declare function isCoreMode(id: ModeId): boolean;
/** The source a spec declares must match the namespace it lives in. */
export declare function namespaceForSource(source: 'core' | 'user' | 'workspace'): ModeNamespace;
//# sourceMappingURL=ModeId.d.ts.map