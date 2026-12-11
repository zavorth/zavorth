import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from '@jest/globals';
import { SqliteDecisionStore } from '../../../src/domain/decisions/infrastructure/SqliteDecisionStore.js';
import {
  adaptInquiryToDecisionInput,
  adaptPermissionToDecisionInput,
  adaptValueTransactionToDecisionInput,
} from '../../../src/domain/decisions/adapters/DecisionSystemUnificationAdapters.js';
import {
  PluggablePaymentRailRegistry,
  type IPaymentRailAdapter,
} from '../../../src/domain/value-hub/application/PluggablePaymentRailRegistry.js';
import { SqliteEvalStore } from '../../../src/domain/ecosystem/evals/SqliteEvalStore.js';
import { CalDavCalendarAdapter } from '../../../src/shared/runtime/capability/packs/office/adapters/CaldavCalendarAdapter.js';
import { JmapMailAdapter } from '../../../src/shared/runtime/capability/packs/office/adapters/JmapMailAdapter.js';
import { FollowUpSuggestionService } from '../../../src/domain/execution/application/services/FollowUpSuggestionService.js';
import { ZavorthFederatedMeshControlPlaneService as BarrelMesh } from '../../../src/application/services/ZavorthFederatedMeshControlPlaneService.js';
import { ZavorthFederatedMeshControlPlaneService as CanonicalMesh } from '../../../src/domain/channels/application/mesh/ZavorthFederatedMeshControlPlaneService.js';

const tempDirs: string[] = [];

function createTempDbPath(name: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-complete-'));
  tempDirs.push(dir);
  return path.join(dir, name);
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('Remaining Modules Completeness & Agnostic Contracts', () => {
  it('persists unified decisions in SqliteDecisionStore and adapts inquiry, permission, and value rails', () => {
    const dbPath = createTempDbPath('decisions.sqlite');
    const store1 = new SqliteDecisionStore(dbPath);
    const inquiry = adaptInquiryToDecisionInput({
      id: 'dec-inq-1',
      orgId: 'org-1',
      conversationId: 'conv-1',
      question: 'Choose deployment region',
      options: [{ id: 'eu', label: 'EU West' }],
      requestedBy: 'agent-1',
      requestedTo: 'user-1',
    });
    expect(inquiry.purpose).toBe('clarification');
    expect(
      adaptPermissionToDecisionInput({
        orgId: 'org-1',
        conversationId: 'conv-1',
        action: 'Run tests',
        toolName: 'run_command',
        summary: 'Run suite',
        requestedBy: 'agent-1',
        requestedTo: 'user-1',
      }).execution?.executorRef,
    ).toBe('permission:run_command');
    expect(
      adaptValueTransactionToDecisionInput({
        orgId: 'org-1',
        conversationId: 'conv-1',
        railId: 'sepa-instant',
        amount: 25,
        currency: 'EUR',
        recipient: 'host-provider',
        requestedBy: 'agent-1',
        requestedTo: 'user-1',
      }).execution?.executorRef,
    ).toBe('value_hub:sepa-instant');

    try {
      store1.saveRequest({
        id: 'dec-persist-1',
        contractVersion: 1,
        orgId: 'org-1',
        conversationId: 'conv-1',
        purpose: 'approval',
        optionSource: 'static',
        title: 'Approve check',
        summary: 'Verify persistence',
        requestedBy: 'agent-1',
        requestedTo: 'user-1',
        state: 'pending',
        revision: 1,
        priority: 'normal',
        riskLevel: 'low',
        scope: 'workspace',
        ownerOnly: false,
        expiresAt: 9999999999999,
        humanWaiting: true,
        executionStatus: 'not_started',
        createdAt: 1000,
        updatedAt: 1000,
      } as unknown as Parameters<SqliteDecisionStore['saveRequest']>[0]);
    } finally {
      store1.close();
    }

    const store2 = new SqliteDecisionStore(dbPath);
    try {
      expect(store2.getRequest('org-1', 'dec-persist-1')?.title).toBe('Approve check');
    } finally {
      store2.close();
    }
  });

  it('supports agnostic pluggable payment rails in Value Hub with paper-mode fallback and approval gating', async () => {
    const registry = new PluggablePaymentRailRegistry();
    expect(registry.get('paper-universal')?.mode).toBe('paper');

    const denied = await registry.executeWithApproval({
      railId: 'paper-universal',
      amountMinor: 1500,
      currency: 'USD',
      destination: 'acct_demo',
      approvalGrantId: '',
    });
    expect(denied.ok).toBe(false);

    const sepaRail: IPaymentRailAdapter = {
      railId: 'sepa-instant',
      displayName: 'SEPA Instant',
      category: 'bank_transfer',
      supportedCurrencies: ['EUR'],
      mode: 'live',
      quoteTransfer: async (req) => ({
        railId: 'sepa-instant',
        feeMinor: 0,
        estimatedSettlementSeconds: 5,
        normalizedDestination: req.destination.trim().toUpperCase(),
        mode: 'live',
      }),
      executeTransfer: async (req) => ({
        ok: true,
        railId: 'sepa-instant',
        mode: 'live',
        receiptId: `sepa_${req.approvalGrantId}`,
        status: 'submitted',
        message: 'Submitted via SEPA Instant',
        createdAt: new Date().toISOString(),
      }),
    };
    registry.register(sepaRail);

    const executed = await registry.executeWithApproval({
      railId: 'sepa-instant',
      amountMinor: 2500,
      currency: 'EUR',
      destination: 'DE89370400440532013000',
      approvalGrantId: 'grant-99',
    });
    expect(executed.ok).toBe(true);
    expect(executed.receiptId).toBe('sepa_grant-99');
  });

  it('persists eval schedules and runs in SqliteEvalStore across restarts', () => {
    const dbPath = createTempDbPath('evals.sqlite');
    const store1 = new SqliteEvalStore(dbPath);
    store1.upsertSchedule({
      id: 'sched-nightly',
      suiteId: 'regression-core',
      cronExpression: '0 2 * * *',
      enabled: true,
      updatedAt: '2026-12-10T00:00:00Z',
    });
    store1.recordRun({
      runId: 'run-1',
      suiteId: 'regression-core',
      status: 'pass',
      score: 0.98,
      summary: 'All checks passed',
      detailsJson: '{"cases":12}',
      createdAt: '2026-12-10T01:00:00Z',
    });
    store1.close();

    const store2 = new SqliteEvalStore(dbPath);
    expect(store2.listSchedules()).toHaveLength(1);
    expect(store2.listRuns('regression-core')[0]?.score).toBe(0.98);
    store2.close();
  });

  it('provides agnostic CalDAV/JMAP adapters, FollowUpSuggestionService, and deduplicated Mesh barrel', async () => {
    expect(BarrelMesh).toBe(CanonicalMesh);

    const caldav = new CalDavCalendarAdapter(
      { endpointUrl: 'https://cal.example/dav/', username: 'u', password: 'p' },
      async () => new Response('<d:multistatus/>', { status: 207 }),
    );
    const calRes = await caldav.listEvents('2026-12-10T00:00:00Z', '2026-12-11T00:00:00Z');
    expect(calRes.ok).toBe(true);

    const jmap = new JmapMailAdapter(
      { sessionUrl: 'https://mail.example/.well-known/jmap', bearerToken: 'tok' },
      async (url) => {
        if (String(url).includes('well-known/jmap')) {
          return new Response(
            JSON.stringify({
              apiUrl: 'https://mail.example/jmap/api',
              primaryAccounts: { 'urn:ietf:params:jmap:mail': 'acc-1' },
            }),
            { status: 200 },
          );
        }
        return new Response(JSON.stringify({ methodResponses: [] }), { status: 200 });
      },
    );
    expect(await jmap.queryRecentMessages(5)).toEqual({ methodResponses: [] });

    const followUps = new FollowUpSuggestionService({
      generator: {
        generateSuggestions: async () => [
          { id: 'f1', label: 'Summarize actions', prompt: 'Summarize the key next actions.' },
        ],
      },
    });
    expect(
      await followUps.suggestNextTurns({
        userPrompt: 'Plan trip',
        assistantReply: 'Here is your 4-day itinerary.',
      }),
    ).toHaveLength(1);
  });
});
