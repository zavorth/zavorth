import fs from 'fs';
import path from 'path';
import { buildGeminiGenerateContentCurlArgs } from '../../../../src/domain/providers/infrastructure/adapters/MultimodalProviderSelector.js';

/**
 * Transport security regression for the Gemini STT path: the transcription
 * request must send the API key in the `x-goog-api-key` header (exactly like
 * the vision path) and never in the URL query (`?key=...`), where it leaks
 * into logs, proxies and shell history.
 *
 * The selector resolves its transport through a dynamic
 * `import('child_process')`, which bypasses jest's module registry, so the
 * coverage targets the request-construction seam directly: the exported curl
 * argv builder used by the STT call, plus a source-level regression lock.
 * No network IO happens in this suite. The key value below is a test fake,
 * never a live secret.
 */

const FAKE_KEY = 'fake-key-for-test';

function selectorSource(): string {
  return fs.readFileSync(
    path.resolve(__dirname, '..', '..', '..', '..', 'src', 'services', 'plugins', 'MultimodalProviderSelector.ts'),
    'utf8',
  );
}

describe('MultimodalProviderSelector Gemini STT transport (secret out of the URL)', () => {
  it('builds the generateContent argv with the key in the header, never in the URL', () => {
    const payloadFile = path.join('C:', 'tmp', 'stt_gemini_123.json');

    const args = buildGeminiGenerateContentCurlArgs({
      modelId: 'gemini-2.0-flash',
      payloadFile,
      apiKey: FAKE_KEY,
    });

    const urlArg = args.find((arg) => arg.includes('generativelanguage.googleapis.com'));
    expect(urlArg).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent',
    );
    expect(urlArg).not.toContain('key=');
    expect(urlArg).not.toContain(FAKE_KEY);

    const headerArg = args.find((arg) => arg.startsWith('x-goog-api-key:'));
    expect(headerArg).toBe(`x-goog-api-key: ${FAKE_KEY}`);

    // The key value travels exactly once: inside the header argument.
    const argsCarryingTheKey = args.filter((arg) => arg.includes(FAKE_KEY));
    expect(argsCarryingTheKey).toEqual([`x-goog-api-key: ${FAKE_KEY}`]);

    // The payload travels by file reference only.
    expect(args).toContain('-d');
    expect(args[args.indexOf('-d') + 1]).toBe(`@${payloadFile}`);
  });

  it('keeps the regression locked at source level: no key in any Gemini URL', () => {
    const source = selectorSource();

    expect(source).not.toContain(':generateContent?key=');
    expect(source.match(/x-goog-api-key/g)?.length ?? 0).toBeGreaterThanOrEqual(2);
  });
});
