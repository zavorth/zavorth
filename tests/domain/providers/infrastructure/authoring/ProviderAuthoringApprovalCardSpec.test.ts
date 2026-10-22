/**
 * Content contract of the provider authoring approval card.
 *
 * The card is what the operator reads before publishing an agent-authored
 * provider. It carries the harness result and the declared capabilities: the
 * decision is about the code *and* about what the plugin is allowed to touch.
 */

import { describe, expect, it } from '@jest/globals';
import { buildProviderAuthoringApprovalCardSpec } from '../../../../../src/domain/providers/infrastructure/authoring/ProviderAuthoringApprovalCardSpec.js';

describe('provider authoring approval card', () => {
  it('shows the sandbox profile and the declared capabilities', () => {
    const spec = buildProviderAuthoringApprovalCardSpec({
      providerId: 'my-api',
      reason: 'Publish the agent-authored provider "my-api".',
      approvalId: 'approval-1',
      profile: {
        sandboxProfile: 'networked',
        permissions: [
          { kind: 'network.http', scope: 'external' },
          { kind: 'secret.read', scope: 'external' },
        ],
      },
    });

    expect(spec).not.toBeNull();
    const text = (spec?.lines ?? [])
      .map((line) => (line.kind === 'raw' ? String(line.text) : ''))
      .join(' ');
    expect(text).toContain('Sandbox profile: networked');
    expect(text).toContain('network.http/external');
    expect(text).toContain('secret.read/external');
    expect(spec?.metadata?.['sandboxProfile']).toBe('networked');
  });

  it('has no card without an approval id', () => {
    expect(
      buildProviderAuthoringApprovalCardSpec({
        providerId: 'my-api',
        reason: 'Publish the agent-authored provider "my-api".',
      }),
    ).toBeNull();
  });
});
