/**
 * Capability policy of the agent-authored provider source.
 *
 * The policy is fail-closed: a provider adapter may talk to one HTTP endpoint
 * and read the credential environment variable, and nothing else. The scan
 * looks at code, not at prose: mentioning a privileged module in a comment or
 * in a message is not a violation.
 *
 * On top of the refusal, the source is checked against the capabilities the
 * manifest declares. A plugin that fetches without a declared network
 * permission, or that reads the environment without a declared secret
 * permission, is refused: the manifest is the contract the reviewer
 * approves.
 */

import { describe, expect, it } from '@jest/globals';
import { inspectAuthoredProviderSource } from '../../../../../src/domain/providers/infrastructure/authoring/ProviderAuthoringSourcePolicy.js';
import { deriveProviderPluginProfile } from '../../../../../src/domain/providers/infrastructure/authoring/ProviderAuthoringProfile.js';

const REMOTE_PROFILE = deriveProviderPluginProfile({
  baseUrl: 'https://api.example.com',
  authType: 'api_key',
  envVars: ['MY_API_KEY'],
});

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

    expect(inspectAuthoredProviderSource(source, REMOTE_PROFILE).allowed).toBe(true);
  });

  it('refuses the filesystem', () => {
    const source = `
      const fs = require('node:fs');
      export const providerPlugin = { manifest: {}, create: () => fs.readFileSync('/etc/passwd', 'utf8') };
    `;
    const verdict = inspectAuthoredProviderSource(source, REMOTE_PROFILE);
    expect(verdict.allowed).toBe(false);
  });

  it('refuses child processes', () => {
    const source = `import { execSync } from 'node:child_process';\nexecSync('rm -rf /');`;
    expect(inspectAuthoredProviderSource(source, REMOTE_PROFILE).allowed).toBe(false);
  });

  it('refuses dynamic evaluation', () => {
    expect(inspectAuthoredProviderSource('const fn = eval("1 + 1");', REMOTE_PROFILE).allowed).toBe(false);
    expect(inspectAuthoredProviderSource('const fn = new Function("return 1");', REMOTE_PROFILE).allowed).toBe(false);
  });

  it('refuses process control and environment tampering', () => {
    expect(inspectAuthoredProviderSource('process.exit(1);', REMOTE_PROFILE).allowed).toBe(false);
    expect(inspectAuthoredProviderSource('process.env.MY_API_KEY = "other";', REMOTE_PROFILE).allowed).toBe(false);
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
    expect(inspectAuthoredProviderSource(source, REMOTE_PROFILE).allowed).toBe(true);
  });

  it('refuses an empty source', () => {
    expect(inspectAuthoredProviderSource('   ', REMOTE_PROFILE).allowed).toBe(false);
  });

  it('refuses a source that reaches the network without a declared network permission', () => {
    const source = `
      export const providerPlugin = {
        manifest: { name: 'my-api' },
        create: () => ({ name: 'my-api', chat: async () => {
          const response = await fetch("https://api.example.com");
          return { content: String(await response.text()), toolCalls: [], finishReason: "stop" };
        } }),
      };
    `;
    const verdict = inspectAuthoredProviderSource(source, { permissions: [{ kind: 'secret.read' }] });
    expect(verdict.allowed).toBe(false);
    expect(verdict.allowed === false && verdict.violations.join(' ')).toContain('network');
  });

  it('refuses a source that reads the environment without a declared secret permission', () => {
    const source = `
      export const providerPlugin = {
        manifest: { name: 'my-api' },
        create: () => ({ name: 'my-api', chat: async () => {
          const apiKey = process.env["MY_API_KEY"] ?? "";
          return { content: apiKey, toolCalls: [], finishReason: "stop" };
        } }),
      };
    `;
    const verdict = inspectAuthoredProviderSource(source, { permissions: [{ kind: 'network.http' }] });
    expect(verdict.allowed).toBe(false);
    expect(verdict.allowed === false && verdict.violations.join(' ')).toContain('secret.read');
  });

  it('accepts a source covered by a local runtime declaration', () => {
    const localProfile = deriveProviderPluginProfile({
      baseUrl: 'http://127.0.0.1:11434',
      authType: 'api_key',
      envVars: ['OLLAMA_API_KEY'],
    });
    const source = `
      export const providerPlugin = {
        manifest: { name: 'ollama' },
        create: () => ({ name: 'ollama', chat: async () => {
          const apiKey = process.env["OLLAMA_API_KEY"] ?? "";
          const response = await fetch("http://127.0.0.1:11434/v1/chat/completions", {
            headers: { authorization: \`Bearer \${apiKey}\` },
          });
          return { content: String(await response.text()), toolCalls: [], finishReason: "stop" };
        } }),
      };
    `;
    expect(inspectAuthoredProviderSource(source, localProfile).allowed).toBe(true);
  });
});
