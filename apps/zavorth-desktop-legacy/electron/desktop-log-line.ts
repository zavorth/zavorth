/**
 * Desktop log line formatting shared by every desktop log surface:
 * `desktop.log`, the in-app "RECENT LOGS" view, and crash forensics.
 *
 * Older lines carried only a process tag, so lines from
 * different moments were indistinguishable. Every surface now carries an
 * ISO-8601 UTC timestamp, matching the backend `agent.log` /
 * `gateway.log` convention (`2026-07-12 16:22:17,540 INFO ...`).
 */

/**
 * Format one desktop log line with an ISO-8601 UTC timestamp.
 *
 * `stamp` defaults to now; callers that batch multiple lines (a single
 * stdout chunk) pass one shared stamp so the group reads as one event.
 */
export function formatDesktopLogLine(text: string, stamp = new Date().toISOString()): string {
  return `[${stamp}] [zavorth] ${text}`
}
