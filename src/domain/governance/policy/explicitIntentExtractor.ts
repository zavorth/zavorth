import type { ExplicitIntent } from './policyTypes.js';

const DESTRUCTIVE_VERBS = ['delete', 'remove', 'wipe', 'format', 'reset', 'drop', 'destroy', 'force-push', 'force push'];
const NETWORK_VERBS = ['fetch', 'download', 'upload', 'post', 'publish', 'deploy', 'send-request'];
const SEND_VERBS = ['send', 'email', 'publish', 'post', 'notify', 'share'];
const SHELL_VERBS = ['run', 'execute', 'build', 'test', 'install', 'restart', 'deploy'];
const CI_MARKERS = ['ci', 'workflow', 'pipeline', '.github', 'release', 'github action'];
const HOST_SCOPE_MARKERS = ['outside the repo', 'outside the repository', 'system-wide', 'globally', 'host machine', '/etc', 'system32'];

function normalizeText(value: unknown): string {
  return String(value ?? '').toLowerCase();
}

function collectMatches(text: string, candidates: string[]): string[] {
  const found: string[] = [];
  for (const candidate of candidates) {
    if (text.includes(candidate) && !found.includes(candidate)) {
      found.push(candidate);
    }
  }
  return found.slice(0, 10);
}

function collectQuotedTargets(text: string): string[] {
  const targets: string[] = [];
  const quoted = text.match(/["'`][^"'`\n]{1,256}["'`]/g) ?? [];
  for (const entry of quoted.slice(0, 10)) {
    const cleaned = entry.slice(1, -1).trim();
    if (cleaned) targets.push(cleaned.slice(0, 512));
  }
  const paths = text.match(/(?:[a-z]:[\\/]|[\w./-]+\/[\w.-]+|[\w-]+\.(?:ts|js|json|md|py|go|rs))/gi) ?? [];
  for (const entry of paths.slice(0, 10)) {
    const cleaned = entry.trim();
    if (cleaned && !targets.includes(cleaned)) targets.push(cleaned.slice(0, 512));
  }
  return targets.slice(0, 10);
}

/**
 * Extracts explicit user intent from the original request text.
 * Conservative by design: absence of a marker never implies permission.
 */
export class ExplicitIntentExtractor {
  public extract(userText: unknown): ExplicitIntent {
    const text = normalizeText(userText);
    if (!text.trim()) {
      return {
        allowsDestructive: false,
        allowsNetworkEgress: false,
        allowsExternalSend: false,
        allowsShell: false,
        allowsHostScope: false,
        allowsCIPipeline: false,
        targets: [],
        verbs: [],
        confidence: 0.1,
      };
    }
    const destructive = collectMatches(text, DESTRUCTIVE_VERBS);
    const network = collectMatches(text, NETWORK_VERBS);
    const send = collectMatches(text, SEND_VERBS);
    const shell = collectMatches(text, SHELL_VERBS);
    const hostScope = HOST_SCOPE_MARKERS.some((marker) => text.includes(marker));
    const ci = collectMatches(text, CI_MARKERS);
    const verbs = Array.from(new Set([...destructive, ...network, ...send, ...shell, ...ci])).slice(0, 10);
    const signalCount = destructive.length + network.length + send.length + shell.length;
    return {
      allowsDestructive: destructive.length > 0,
      allowsNetworkEgress: network.length > 0,
      allowsExternalSend: send.length > 0,
      allowsShell: shell.length > 0,
      allowsHostScope: hostScope,
      allowsCIPipeline: ci.length > 0,
      targets: collectQuotedTargets(String(userText ?? '')),
      verbs,
      confidence: signalCount > 0 ? 0.82 : 0.6,
    };
  }
}
