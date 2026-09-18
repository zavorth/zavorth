/**
 * Pure helpers for choosing a remote URL during passive update checks.
 *
 * A public install can end up with `origin=git@github.com:NousResearch/hermes-agent.git`.
 * If the user's GitHub SSH key is FIDO2/passkey-backed, a background `git fetch
 * origin` triggers an unexplained hardware-touch prompt. For passive checks
 * against the official repo we substitute the public HTTPS `ls-remote` path,
 * which needs no auth and cannot prompt. Active update/apply flows are left
 * unchanged.
 *
 * Extracted from main.ts so the security-critical remote detection is unit
 * testable without booting Electron (main.ts requires('electron') at load).
 */
declare const OFFICIAL_REPO_HTTPS_URL = "https://github.com/NousResearch/hermes-agent.git";
declare const OFFICIAL_REPO_CANONICAL = "github.com/nousresearch/hermes-agent";
declare function canonicalGitHubRemote(url: any): string;
declare function isSshRemote(url: any): boolean;
declare function isOfficialSshRemote(url: any): boolean;
export { canonicalGitHubRemote, isOfficialSshRemote, isSshRemote, OFFICIAL_REPO_CANONICAL, OFFICIAL_REPO_HTTPS_URL };
