/**
 * One-time Desktop notice for plugins that import pre-decomposition module paths (PR #102117).
 *
 * The Python side (hermes_cli/plugin_compat.py) statically scans the user's enabled external plugins on
 * every CLI/gateway/TUI start and writes HERMES_HOME/.plugin-compat-report.json when any plugin imports a
 * path scheduled for removal on 2026-09-14 (deleting the file when none do). Desktop reads that file at
 * boot and shows ONE modal, then records the dismissal in userData so the same set of affected plugins is
 * never shown again. A *different* set (a new affected plugin, or the removal date passing so the plugins
 * are now disabled) is a new message and shows once more.
 *
 * Pure module: no Electron imports, so it is unit-testable; main.ts owns the dialog.
 */
export declare const REPORT_FILE = ".plugin-compat-report.json";
export declare const DISMISSED_FILE = "plugin-compat-dismissed.json";
export interface PluginCompatHit {
    file: string;
    line: number;
    old: string;
    new: string;
}
export interface PluginCompatReport {
    removal_date: string;
    in_effect: boolean;
    written_at?: string;
    plugins: Record<string, PluginCompatHit[]>;
    lines: [string, string];
}
/** Stable identity of a report: which plugins, how many hits each, and whether removal is in effect. */
export declare function reportKey(report: PluginCompatReport): string;
export declare function readReport(hermesHome: string): PluginCompatReport | null;
export declare function wasDismissed(userData: string, key: string): boolean;
export declare function recordDismissed(userData: string, key: string): void;
export interface PendingNotice {
    key: string;
    title: string;
    message: string;
    detail: string;
}
/** The modal to show this boot, or null (no report, or this exact report already dismissed). */
export declare function pendingNotice(hermesHome: string, userData: string): PendingNotice | null;
