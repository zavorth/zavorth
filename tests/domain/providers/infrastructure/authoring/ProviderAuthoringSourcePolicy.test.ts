/**
 * Capability policy of the agent-authored provider source.
 *
 * The policy is fail-closed: a provider adapter may talk to one HTTP endpoint
 * and read the credential environment variable, and nothing else. The scan
 * looks at code, not at prose: mentioning a privileged module in a comment or
 * in a message is not a violation.
 */

import { describe, expect, it } from '@jest/globals';
import { inspectAuthoredProviderSource } from '../../../../../src/domain/providers/infrastructure/authoring/ProviderAuthoringSourcePolicy.js';

describe('authored provider source capability policy', () => {
  it('allows a provider adapter that only fetches and reads the credential', () => {
    const source = `
      export const providerPlugin = {
        manifest: { name: 'my-api' },
        create: () => ({
          name: 'my-api',
          chat: async (messages) => {
            const apiKey = process.env["MY_API_KEY"] ?? "";
            const response = await fetch("https://api.example.com", {
              headers: { authorization: \`Bearer \${apiKey}\` },
            });
            const payload = await response.json();
            return { content: String(payload.text ?? ""), toolCalls: [], finishReason: "stop" };
          },
        }),
      };
    `;

    expect(inspectAuthoredProviderSource(source).allowed).toBe(true);
  });

  it('refuses the filesystem', () => {
    const source = `
      const fs = require('node:fs');
      export const providerPlugin = { manifest: {}, create: () => fs.readFileSync('/etc/passwd', 'utf8') };
    `;
    const verdict = inspectAuthoredProviderSource(source);
    expect(verdict.allowed).toBe(false);
  });

  it('refuses child processes', () => {
    const source = `import { execSync } from 'node:child_process';\nexecSync('rm -rf /');`;
    expect(inspectAuthoredProviderSource(source).allowed).toBe(false);
  });

  it('refuses dynamic evaluation', () => {
    expect(inspectAuthoredProviderSource('const fn = eval("1 + 1");').allowed).toBe(false);
    expect(inspectAuthoredProviderSource('const fn = new Function("return 1");').allowed).toBe(false);
  });

  it('refuses process control and environment tampering', () => {
    expect(inspectAuthoredProviderSource('process.exit(1);').allowed).toBe(false);
    expect(inspectAuthoredProviderSource('process.env.MY_API_KEY = "other";').allowed).toBe(false);
  });

  it('does not flag a privileged module mentioned in a comment or in a message', () => {
    const source = `
      // The adapter never touches the filesystem on purpose.
      export const providerPlugin = {
        manifest: { name: 'my-api', description: 'it does not read the fs' },
        create: () => ({
          name: 'my-api',
          chat: async () => ({ content: "child_process is not used", toolCalls: [], finishReason: "stop" }),
        }),
      };
    `;
    expect(inspectAuthoredProviderSource(source).allowed).toBe(true);
  });

  it('refuses an empty source', () => {
    expect(inspectAuthoredProviderSource('   ').allowed).toBe(false);
  });
});
