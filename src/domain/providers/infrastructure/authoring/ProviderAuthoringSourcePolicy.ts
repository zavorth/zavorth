/**
 * Capability policy for agent-authored provider source.
 *
 * An authored plugin only needs to talk to one HTTP endpoint and to read the
 * credential from the environment. Anything that grants process authority —
 * the filesystem, child processes, raw sockets, dynamic evaluation — is
 * refused before the code is ever compiled or loaded.
 *
 * The verdict is fail-closed: an unknown or suspicious construct is a
 * violation, never a warning. The authoring loop feeds the violations back to
 * the agent, so a refusal is a repairable instruction rather than a dead end.
 */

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

export type ProviderAuthoringSourceVerdict =
  | { allowed: true }
  | { allowed: false; violations: string[] };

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
 */
export function inspectAuthoredProviderSource(source: string): ProviderAuthoringSourceVerdict {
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

  return violations.length > 0 ? { allowed: false, violations } : { allowed: true };
}
