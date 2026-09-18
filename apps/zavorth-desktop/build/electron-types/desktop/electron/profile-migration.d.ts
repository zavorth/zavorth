import type { Dirent } from 'node:fs';
export declare const PROFILE_SCORE_MIN_SIZE_BYTES = 1024;
export interface MigrationDeps {
    legacyActivePath: string;
    /** Default profile home (`~/.hermes`). Default's state.db and gateway.pid live here. */
    hermesHome: string;
    /** Named-profile root (`~/.hermes/profiles`). Does not contain `default`. */
    profilesRoot: string;
    existsSync: (path: string) => boolean;
    readFileSync: (path: string, encoding: 'utf8') => string;
    statSync: (path: string) => {
        size: number;
        mtimeMs: number;
    };
    readdirSync: (path: string, options?: {
        withFileTypes?: boolean;
    }) => Dirent[];
    isHermesProcess: (pid: number) => boolean;
    now: () => number;
    writeJson: (path: string, payload: MigrationDecision) => void;
    isValidProfileName: (name: string) => boolean;
}
export interface MigrationDecision {
    profile: string | null;
    /** True when chosen from the state.db heuristic (auto-detected), undefined when explicit. */
    _migrated?: boolean;
}
/**
 * Production layout: default IS `hermesHome`; named profiles are children of
 * `profilesRoot`. There is no `profiles/default` directory on a normal install.
 */
export declare function profileStateDbPath(name: string, hermesHome: string, profilesRoot: string): string;
export declare function profileGatewayPidPath(name: string, hermesHome: string, profilesRoot: string): string;
/**
 * Parse the legacy CLI-sticky file. Returns the trimmed name on success, null when
 * missing/unreadable/empty, undefined when present but invalid (so the caller can
 * distinguish "explicitly chose default" from "no legacy file at all"). The
 * `'default'` profile is always rejected here — it's an implicit fallback, never a
 * user-chosen CLI value, and accepting it would suppress the heuristic rung that
 * is the whole point of this migration.
 */
export declare function readLegacyActiveProfile(legacyActivePath: string, readFile: MigrationDeps['readFileSync'], isValid: MigrationDeps['isValidProfileName']): string | null | undefined;
/**
 * Return the profile names whose gateway.pid file points to a live hermes process.
 * Tolerates missing/malformed pid files and stale-but-recycled PIDs (the latter is
 * the whole reason we check both liveness AND cmdline identity).
 *
 * `hermesHome` is optional so existing call sites that only pass `profilesRoot`
 * still work: it is derived as the parent of `…/profiles`.
 */
export declare function findRunningGatewayProfiles(profilesRoot: string, allProfiles: string[], deps: Pick<MigrationDeps, 'existsSync' | 'readFileSync' | 'isHermesProcess'> & {
    hermesHome?: string;
}): string[];
/**
 * Hybrid recency × size score for a state.db file. Returns null when the file is
 * missing. The formula picks the primary workspace across profiles whose databases
 * have been touched at similar times — a 409 MB DB beats a 28 MB one even with a
 * slightly newer mtime. Floors the recency weight at 0.1 so a profile touched
 * years ago but never deleted still scores > 0 if its DB is large.
 */
export declare function scoreStateDb(dbPath: string, now: number, stat: MigrationDeps['statSync']): number | null;
/**
 * Pure decision logic. Returns null when nothing migratable was found.
 * - legacy non-null → always prefer (no _migrated flag, user-chosen)
 * - running.length === 1 → prefer that profile (no flag, gateway-owned)
 * - state.db heuristic → set _migrated=true (auto-detected)
 * - best === 'default' → suppress write (single-profile fallback)
 */
export declare function decideMigration(legacyActive: string | null | undefined, running: string[], candidates: string[], deps: MigrationDeps, score: (dbPath: string) => number | null): MigrationDecision | null;
/**
 * List named profile directory names under `profilesRoot`. A directory named
 * `default` is accepted if present (unusual) but production default is not a
 * child of this folder — see `withDefaultCandidate`.
 */
export declare function listProfileDirs(deps: MigrationDeps): string[];
/** Default is always a candidate; it is `$HERMES_HOME`, not `$HERMES_HOME/profiles/default`. */
export declare function withDefaultCandidate(named: string[]): string[];
/**
 * Read an existing active-profile.json. Returns null when missing/malformed.
 * `_migrated: true` means the first-boot heuristic wrote it (safe to re-score).
 * Absence of that flag is a user/CLI choice and must not be overwritten.
 */
export declare function readExistingPreference(desktopProfileConfigPath: string, readFile: MigrationDeps['readFileSync']): {
    profile: string | null;
    migrated: boolean;
} | null;
/**
 * First-boot seed, plus repair of heuristic-owned files (`_migrated: true`).
 * User-selected files (no `_migrated`) are never overwritten. When a repaired
 * heuristic would now pick default, write `{ profile: null }` so Desktop drops
 * `--profile` instead of pinning `default`.
 */
export declare function migrateActiveProfileIfMissing(desktopProfileConfigPath: string, deps: MigrationDeps): boolean;
