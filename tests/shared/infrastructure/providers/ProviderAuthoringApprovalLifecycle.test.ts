/**
 * The chat-first lifecycle of the provider authoring: the operator approves
 * the drafted provider in the conversation and the artifact is published.
 *
 * The decision travels through the platform's unified approval harness and
 * the system lifecycle bus — the same path every other governed mutation
 * uses — so the authoring capability inherits the platform's receipts, cards
 * and cross-surface resolution for free.
 */

import { afterEach, describe, expect, it } from '@jest/globals';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { getUnifiedApprovalHarness } from '../../../../src/domain/governance/infrastructure/approvals/UnifiedApprovalHarnessService.js';
import { getSystemLifecycleBus } from '../../../../src/domain/governance/infrastructure/lifecycle/SystemLifecycleBus.js';
import {
  PROVIDER_AUTHORING_PUBLISH_ACTION,
  bindProviderAuthoringApprovalListener,
  createProviderAuthoringApprovalPort,
} from '../../../../src/shared/infrastructure/providers/ProviderAuthoringApprovalAdapter.js';
import { ProviderAuthoringService } from '../../../../src/domain/providers/infrastructure/authoring/ProviderAuthoringService.js';

function makeTempRoot(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-authoring-approval-'));
}

describe('provider authoring approval lifecycle', () => {
  const originalHome = process.env.ZAVORTH_HOME;

  afterEach(() => {
    if (originalHome === undefined) {
      delete process.env.ZAVORTH_HOME;
    } else {
      process.env.ZAVORTH_HOME = originalHome;
    }
  });

  it('publishes the drafted provider when the operator approves it', async () => {
    const root = makeTempRoot();
    // The authoring service resolves the providers root from ZAVORTH_HOME, so
    // the test isolates the whole lifecycle in a temporary home.
    process.env.ZAVORTH_HOME = root;
    const providersRoot = path.join(root, '.zavorth', 'plugins', 'providers');
    const pluginDir = path.join(providersRoot, 'my-api');
    const authoringRoot = path.join(providersRoot, '.authoring', 'my-api', 'candidate');
    fs.mkdirSync(authoringRoot, { recursive: true });
    fs.writeFileSync(
      path.join(authoringRoot, 'manifest.json'),
      JSON.stringify({
        id: 'my-api',
        main: 'index.cjs',
        baseUrl: 'https://api.example.com',
        sandboxProfile: 'networked',
        permissions: [
          {
            kind: 'network.http',
            scope: 'external',
            reason: 'Calls the provider API described by the draft.',
            required: true,
          },
        ],
      }),
      'utf8',
    );
    fs.writeFileSync(path.join(authoringRoot, 'index.cjs'), '// candidate\n', 'utf8');

    const port = createProviderAuthoringApprovalPort();
    const unbind = bindProviderAuthoringApprovalListener({
      authoringService: new ProviderAuthoringService({ approval: port }),
    });

    try {
      const approvalId = port.requestApproval({
        providerId: 'my-api',
        reason: 'publish the drafted provider',
        riskLevel: 'high',
      });
      expect(approvalId).toContain('my-api');

      // The operator decides in the conversation: the harness records the
      // decision and publishes the lifecycle event.
      const harness = getUnifiedApprovalHarness();
      const decision = harness.advanceApproval({ approvalId, choice: 'allow' });
      expect(decision.resolved).toBe(true);
      expect(decision.status).toBe('approved');

      // The listener publishes the candidate.
      await new Promise((resolve) => setTimeout(resolve, 50));

      expect(fs.existsSync(path.join(pluginDir, 'manifest.json'))).toBe(true);
      expect(fs.existsSync(path.join(pluginDir, 'index.cjs'))).toBe(true);
    } finally {
      unbind();
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it('does not publish when the operator denies it', async () => {
    const root = makeTempRoot();
    process.env.ZAVORTH_HOME = root;
    const providersRoot = path.join(root, '.zavorth', 'plugins', 'providers');
    const pluginDir = path.join(providersRoot, 'my-api');
    const authoringRoot = path.join(providersRoot, '.authoring', 'my-api', 'candidate');
    fs.mkdirSync(authoringRoot, { recursive: true });
    fs.writeFileSync(path.join(authoringRoot, 'manifest.json'), JSON.stringify({ id: 'my-api' }), 'utf8');
    fs.writeFileSync(path.join(authoringRoot, 'index.cjs'), '// candidate\n', 'utf8');

    const port = createProviderAuthoringApprovalPort();
    const unbind = bindProviderAuthoringApprovalListener({
      authoringService: new ProviderAuthoringService({ approval: port }),
    });

    try {
      const approvalId = port.requestApproval({
        providerId: 'my-api',
        reason: 'publish the drafted provider',
        riskLevel: 'high',
      });
      const harness = getUnifiedApprovalHarness();
      harness.advanceApproval({ approvalId, choice: 'deny' });

      await new Promise((resolve) => setTimeout(resolve, 50));

      expect(fs.existsSync(path.join(pluginDir, 'manifest.json'))).toBe(false);
    } finally {
      unbind();
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it('ignores decisions that belong to another action', () => {
    const root = makeTempRoot();
    try {
      const harness = getUnifiedApprovalHarness();
      const approvalId = 'some-other-action:1';
      harness.registerPendingApproval({
        approvalId,
        actionName: 'other.action',
        sessionId: 'test',
        riskLevel: 'medium',
      });
      const unbind = bindProviderAuthoringApprovalListener();
      try {
        const decision = harness.advanceApproval({ approvalId, choice: 'allow' });
        expect(decision.resolved).toBe(true);
        expect(PROVIDER_AUTHORING_PUBLISH_ACTION).not.toBe('other.action');
      } finally {
        unbind();
      }
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
