/**
 * Capability policy for agent-authored provider source.
 *
 * An authored plugin only needs to talk to one HTTP endpoint and to read the
 * credential from the environment. Anything that grants process authority —
 * the filesystem, child processes, raw sockets, dynamic evaluation — is
 * refused before the code is ever compiled or loaded.
 *
 * On top of that refusal, the policy checks the source against the
 * capabilities the manifest declares: a plugin that reaches for the network
 * or for the environment without declaring the matching permission is
 * refused. The declaration is therefore the specification of the plugin, and
 * the gate is what keeps the code inside it.
 *
 * The verdict is fail-closed: an unknown or suspicious construct is a
 * violation, never a warning. The authoring loop feeds the violations back to
 * the agent, so a refusal is a repairable instruction rather than a dead end.
 */

import type { ZavorthPackagePermissionKind } from '../../../ecosystem/application/contracts/ZavorthPackageManifest.js';

/** Modules an authored provider plugin has no reason to touch. */
const FORBIDDEN_MODULE_PATTERN =
  /\b(?:require|import)\s*\(?\s*['"](?:node:)?(?:fs|fs\/promises|child_process|worker_threads|cluster|vm|v8|inspector|dgram|net|tls|http2|os|dns|perf_hooks|async_hooks)['"]/g;

/** The ESM import form: `import { x } from 'node:child_process'`. */
const FORBIDDEN_MODULE_FROM_PATTERN =
  /\bfrom\s*['"](?:node:)?(?:fs|fs\/promises|child_process|worker_threads|cluster|vm|v8|inspector|dgram|net|tls|http2|os|dns|perf_hooks|async_hooks)['"]/g;

/** Dynamic evaluation: the classic escape from any static review. */
const FORBIDDEN_EVALUATION_PATTERN = /\b(?:eval|Function)\s*\(|\bnew\s+Function\b|\bimport\s*\(/g;

/** Process-level powers that no provider adapter needs. */
const FORBIDDEN_PROCESS_PATTERN = /\bprocess\s*\.\s*(?:exit|kill|kill\s*\(|abort|abort\s*\(|binding|dlopen|setuid|chdir|umask)\b|\bprocess\s*\[\s*['"](?:exit|kill|binding)['"]\s*\]/g;

/** Direct environment tampering: the credential fallback must stay read-only. */
const FORBIDDEN_ENV_WRITE_PATTERN = /\bprocess\s*\.\s*env\s*(?:\.|\[\s*['"][^'"]+['"]\s*\]\s*=)\s*[^=]/g;

/** The ways an authored plugin can reach the network. */
const NETWORK_USAGE_PATTERN =
  /\bfetch\s*\(|\baxios\b|\bXMLHttpRequest\b|\bhttps?\s*\.\s*(?:request|get)\s*\(|\bnew\s+WebSocket\b|\bnet\s*\.\s*connect\s*\(|\bundici\b/g;

/** The ways an authored plugin can read the environment (its credential). */
const ENVIRONMENT_READ_PATTERN = /\bprocess\s*\.\s*env\b/g;

/** The permission kinds that cover network access. */
const NETWORK_PERMISSION_KINDS: ReadonlySet<ZavorthPackagePermissionKind> = new Set([
  'network.http',
  'network.websocket',
  'network.external',
  'network.local',
]);

export type ProviderAuthoringSourceVerdict =
  | { allowed: true; violations?: undefined }
  | { allowed: false; violations: string[] };

/**
 * The capabilities the manifest declares for the plugin under review.
 */
export type ProviderAuthoringDeclaredCapabilities = {
  permissions: ReadonlyArray<{ kind: ZavorthPackagePermissionKind }>;
};

/**
 * Removes comments so the scan looks at code only. String literals are kept:
 * the evidence of a privileged module import lives inside a literal, and a
 * literal that merely mentions a module is not an import (the patterns require
 * the `require`/`import` call shape).
 */
function stripComments(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/(^|[^:])\/\/[^\n]*/g, '$1 ');
}

function collectMatches(source: string, pattern: RegExp): string[] {
  const matches = new Set<string>();
  for (const match of source.matchAll(pattern)) {
    matches.add(match[0].replace(/\s+/g, ' ').trim());
  }
  return Array.from(matches);
}

/**
 * Inspects an authored provider source against the capability policy.
 *
 * The source is checked against the capabilities the manifest declares: what
 * the code does has to be covered by what the manifest asked for. The
 * declaration is mandatory, so a source is never reviewed without the
 * contract it has to respect.
 */
export function inspectAuthoredProviderSource(
  source: string,
  declared: ProviderAuthoringDeclaredCapabilities,
): ProviderAuthoringSourceVerdict {
  const code = stripComments(String(source || ''));
  if (code.trim().length === 0) {
    return { allowed: false, violations: ['The authored source is empty.'] };
  }

  const violations: string[] = [
    ...[...collectMatches(code, FORBIDDEN_MODULE_PATTERN), ...collectMatches(code, FORBIDDEN_MODULE_FROM_PATTERN)]
      .map((match) => `Uses a privileged module (${match}); a provider adapter may only use fetch and read the credential environment variable.`),
    ...collectMatches(code, FORBIDDEN_EVALUATION_PATTERN)
      .map((match) => `Uses dynamic evaluation (${match}); a provider adapter must declare its behaviour in static source.`),
    ...collectMatches(code, FORBIDDEN_PROCESS_PATTERN)
      .map((match) => `Uses a process-level power (${match}); a provider adapter has no reason to control the process.`),
    ...collectMatches(code, FORBIDDEN_ENV_WRITE_PATTERN)
      .map((match) => `Writes to the environment (${match}); the credential fallback is read-only.`),
  ];

  violations.push(...collectUndeclaredCapabilityViolations(code, declared));

  return violations.length > 0 ? { allowed: false, violations } : { allowed: true };
}

/**
 * Compares the capabilities the code exercises with the capabilities the
 * manifest declares. A capability the code uses but the manifest never asked
 * for is a violation: the manifest is the contract the reviewer approves.
 */
function collectUndeclaredCapabilityViolations(
  code: string,
  declared: ProviderAuthoringDeclaredCapabilities,
): string[] {
  const declaredKinds = new Set(declared.permissions.map((permission) => permission.kind));
  const violations: string[] = [];

  const networkUse = collectMatches(code, NETWORK_USAGE_PATTERN);
  if (networkUse.length > 0 && !Array.from(NETWORK_PERMISSION_KINDS).some((kind) => declaredKinds.has(kind))) {
    violations.push(
      `Reaches the network (${networkUse.join(', ')}) but the manifest declares no network permission ` +
        `(network.http or network.local); the plugin must declare the capability it needs.`,
    );
  }

  if (collectMatches(code, ENVIRONMENT_READ_PATTERN).length > 0 && !declaredKinds.has('secret.read')) {
    violations.push(
      'Reads the environment but the manifest declares no secret.read permission; ' +
        'a plugin may only read the environment when it declares the credential capability.',
    );
  }

  return violations;
}
