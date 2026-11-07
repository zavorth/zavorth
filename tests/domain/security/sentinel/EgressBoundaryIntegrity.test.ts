import { describe, expect, it } from '@jest/globals';
import fs from 'node:fs';
import path from 'node:path';

/**
 * The network boundary covers the transport the agent actually uses: the global
 * `fetch`, which the provider SDK takes at construction time. A client built
 * with its own transport would bypass the gate, and the bypass would be silent -
 * which is the failure mode this rule exists to prevent.
 *
 * This is a guard on the boundary, not a test of it: it fails when someone adds
 * a second transport, which is the only way the gate stops being one boundary.
 */

const REPO_ROOT = path.resolve(__dirname, '..', '..', '..', '..');

function collectSourceFiles(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === '.git' || entry.name === 'dist') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) collectSourceFiles(full, out);
    else if (/\.(ts|tsx)$/.test(entry.name)) out.push(full);
  }
  return out;
}

/** `new OpenAI({ ... fetch ... })` and friends: a client that owns its transport. */
const CUSTOM_TRANSPORT = /new\s+\w*(?:OpenAI|Anthropic|Client)\s*\(\s*\{[^}]*\bfetch\s*:/;

describe('the network boundary has no bypass', () => {
  const files = collectSourceFiles(path.join(REPO_ROOT, 'src'));

  it('finds the source tree it is meant to guard', () => {
    expect(files.length).toBeGreaterThan(100);
  });

  it('refuses a caller that smuggles its own transport into a provider client', () => {
    // The provider SDKs are OpenAI/Anthropic-style clients. A sandbox or a
    // template renderer that replaces fetch for its own isolated runtime is a
    // different surface and not what the boundary governs; what it governs is
    // the transport the agent uses to reach a provider.
    const offenders: string[] = [];
    for (const file of files) {
      if (file.includes(path.join('domain', 'security', 'sentinel'))) continue;
      const source = fs.readFileSync(file, 'utf8');
      const withFetch = /new\s+(?:OpenAI|Anthropic|\w*Client)\s*\(\s*\{[\s\S]{0,400}?\bfetch\s*:/;
      const looksLikeProviderClient = /apiKey|api\.openai\.com|api\.anthropic\.com|generativelanguage/i.test(source);
      if (withFetch.test(source) && looksLikeProviderClient) {
        offenders.push(path.relative(REPO_ROOT, file).replace(/\\/g, '/'));
      }
    }

    expect(offenders).toEqual([]);
  });

  it('refuses a third boundary: the sandbox broker is the only other writer, and it is one we know', () => {
    // `sandboxBroker` already replaces the global fetch for the plugin sandbox.
    // It loads with the plugin stack, which is after the boot, so it wraps the
    // gate rather than being bypassed by it. That is the one coexisting writer
    // we accept - and it is accepted by name, so a new one cannot slip in as
    // "another special case".
    const KNOWN_COEXISTING = [
      'src/domain/ecosystem/plugin-sdk/sandboxBroker.ts',
      // Emits sandboxed code that *removes* fetch, which is the opposite of a
      // second boundary. Recognised by name with its reason, so a genuine new
      // writer cannot slip in disguised as another special case.
      'src/domain/surface/infrastructure/templates/SandboxedTemplateRenderer.ts',
    ];
    const offenders: string[] = [];
    for (const file of files) {
      const relative = path.relative(REPO_ROOT, file).replace(/\\/g, '/');
      if (relative === 'src/domain/security/sentinel/SentinelEgressGate.ts') continue;
      if (KNOWN_COEXISTING.includes(relative)) continue;
      const source = fs.readFileSync(file, 'utf8');
      // The name has to be exact: `globalThis.__zvBroker` and `globalThis.fetchImpl`
      // are unrelated globals, and a rule that caught them would fail for the
      // wrong reason and train people to ignore it.
      const writesGlobalFetch =
        /globalThis\s*\.\s*fetch\s*=(?!=)/.test(source) ||
        /defineProperty\(\s*globalThis\s*,\s*['"]fetch['"]/.test(source);
      if (writesGlobalFetch) offenders.push(relative);
    }

    expect(offenders).toEqual([]);
  });

  it('keeps exactly one module that installs the boundary', () => {
    const installers = files.filter((file) => {
      const source = fs.readFileSync(file, 'utf8');
      return /setGlobalDispatcher|globalThis\s*\.\s*fetch\s*=/.test(source) && file.includes('Sentinel');
    });

    expect(installers.map((f) => path.relative(REPO_ROOT, f).replace(/\\/g, '/'))).toEqual([
      'src/domain/security/sentinel/SentinelEgressGate.ts',
    ]);
  });
});
