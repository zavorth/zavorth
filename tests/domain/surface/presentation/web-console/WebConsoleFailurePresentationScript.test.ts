import { describe, it, expect } from '@jest/globals';

import { buildRuntimeShellScript } from '../../../../../src/domain/surface/presentation/web-console/WebConsoleRuntimeShellScript.js';
import { buildWebConsoleFailurePayload } from '../../../../../src/domain/surface/presentation/web-console/WebConsoleFailurePayload.js';

const script = buildRuntimeShellScript();

/**
 * Phase U3: the web-console script renders failures from the unified
 * failure-presentation descriptor. These tests pin the two halves of the
 * contract: the script exposes a renderer that never echoes a raw error
 * message, and the renderer consumes the server-composed descriptor.
 */
describe('web-console runtime shell script — phase U3 failure presentation', () => {
  it('exposes the unified failure renderer to the browser', () => {
    expect(script).toContain('function renderCliErrorToText(error)');
    expect(script).toContain('function buildCliFailureError(message, presentation)');
  });

  it('never echoes a raw error message to the user surface', () => {
    expect(script).not.toContain('err.message : String(error)');
    expect(script).not.toContain('? err.message :');
  });

  it('routes every error display through the unified renderer', () => {
    const rawMessageDisplays = script.split('\n').filter((line) => {
      const trimmed = line.trim();
      if (trimmed.startsWith('//') || trimmed.startsWith('"//')) {
        return false;
      }
      return trimmed.includes('err.message');
    });
    expect(rawMessageDisplays).toEqual([]);
  });

  it('carries the server-composed descriptor into the browser error', () => {
    expect(script).toContain('buildCliFailureError(payload?.error');
    expect(script).toContain('payload?.presentation');
  });
});

describe('web-console failure payload — phase U3', () => {
  it('feeds the browser renderer with composed copy instead of a raw message', () => {
    const payload = buildWebConsoleFailurePayload(
      Object.assign(new Error('provider says no'), { category: 'quota' }),
    );

    expect(payload.presentation.whatHappened).toContain('quota');
    expect(payload.presentation.tryCommands).toEqual(['zavorth providers switch']);
    expect(payload.presentation.reference).toMatch(/^err_[0-9a-f]{8}$/);
    expect(JSON.stringify(payload)).not.toContain('provider says no');
  });
});
