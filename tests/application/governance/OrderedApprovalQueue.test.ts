import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  OrderedApprovalQueueService,
  type OrderedApprovalItem,
  type ApprovalItemReceipt,
} from '../../../src/application/governance/OrderedApprovalQueueService.js';
import {
  ZavorthMnemosFtsIndexService,
  type HistoricalPromptRecord,
} from '../../../src/domain/memory/application/ZavorthMnemosFtsIndexService.js';

describe('OrderedApprovalQueue & Historical Prompt FTS (F17.2)', () => {
  let queueService: OrderedApprovalQueueService;
  let tempDir: string;
  let ftsService: ZavorthMnemosFtsIndexService;

  beforeEach(() => {
    queueService = new OrderedApprovalQueueService({ defaultMaxDepth: 3 });
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-f17-2-'));
    fs.mkdirSync(path.join(tempDir, '.zavorth', 'wiki'), { recursive: true });
    fs.writeFileSync(
      path.join(tempDir, '.zavorth', 'wiki', 'index.json'),
      JSON.stringify({ root: '.zavorth/wiki', pages: [] }),
    );
    ftsService = new ZavorthMnemosFtsIndexService({ projectRoot: tempDir });
  });

  afterEach(() => {
    queueService.clearForTests();
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {
      // Ignored
    }
  });

  describe('Ordered Approval Stack & Receipts', () => {
    it('enforces FIFO ordering, toast depth limit, and individual receipts for 5 approvals', () => {
      // Enqueue 5 distinct approvals
      const items: OrderedApprovalItem[] = [];
      for (let i = 1; i <= 5; i++) {
        items.push(
          queueService.enqueue({
            approvalId: `appr-00${i}`,
            sessionId: 'session-alpha',
            actionName: `tool_action_${i}`,
            summary: `Run action ${i} on system`,
            riskLevel: i > 3 ? 'high' : 'low',
          }),
        );
      }

      // Visible stack respects default max depth of 3
      const stack = queueService.getVisibleStack(3);
      expect(stack.totalPending).toBe(5);
      expect(stack.visible.length).toBe(3);
      expect(stack.queuedCount).toBe(2);
      expect(stack.focusedItem?.approvalId).toBe('appr-001');

      // Operator advances first item (equivalent to Enter key -> 'once')
      const receipt1 = queueService.advance({
        approvalId: 'appr-001',
        choice: 'once',
        resolvedBy: 'operator-1',
      });

      expect(receipt1).not.toBeNull();
      expect(receipt1?.approvalId).toBe('appr-001');
      expect(receipt1?.choice).toBe('once');
      expect(receipt1?.status).toBe('approved');
      expect(receipt1?.receiptId).toMatch(/^rcpt-/);

      // Verify receipt can be retrieved independently
      const retrieved1 = queueService.getReceipt('appr-001');
      expect(retrieved1?.receiptId).toBe(receipt1?.receiptId);

      // Next item in stack becomes focused
      const stackAfter1 = queueService.getVisibleStack(3);
      expect(stackAfter1.totalPending).toBe(4);
      expect(stackAfter1.visible.length).toBe(3);
      expect(stackAfter1.queuedCount).toBe(1);
      expect(stackAfter1.focusedItem?.approvalId).toBe('appr-002');

      // Sequentially advance all remaining 4 items with individual receipts
      const receipts: ApprovalItemReceipt[] = [receipt1!];
      for (let i = 2; i <= 5; i++) {
        const r = queueService.advance({
          choice: i === 4 ? 'deny' : 'once',
          resolvedBy: `operator-${i}`,
        });
        expect(r).not.toBeNull();
        expect(r?.approvalId).toBe(`appr-00${i}`);
        expect(r?.status).toBe(i === 4 ? 'denied' : 'approved');
        receipts.push(r!);
      }

      // Verify all 5 receipts are unique and verifiable
      const receiptIds = new Set(receipts.map((r) => r.receiptId));
      expect(receiptIds.size).toBe(5);

      // Queue is now empty
      const emptyStack = queueService.getVisibleStack(3);
      expect(emptyStack.totalPending).toBe(0);
      expect(emptyStack.visible.length).toBe(0);
      expect(emptyStack.queuedCount).toBe(0);
      expect(emptyStack.focusedItem).toBeNull();
    });

    it('supports standing grants with "session" scope', () => {
      // Enqueue 3 items in session-1 and 1 in session-2
      queueService.enqueue({
        approvalId: 's1-bash-1',
        sessionId: 'session-1',
        actionName: 'bash_exec',
        summary: 'Run bash script 1',
      });
      queueService.enqueue({
        approvalId: 's1-bash-2',
        sessionId: 'session-1',
        actionName: 'bash_exec',
        summary: 'Run bash script 2',
      });
      queueService.enqueue({
        approvalId: 's1-other',
        sessionId: 'session-1',
        actionName: 'file_write',
        summary: 'Write file',
      });
      queueService.enqueue({
        approvalId: 's2-bash-1',
        sessionId: 'session-2',
        actionName: 'bash_exec',
        summary: 'Run bash script in session 2',
      });

      expect(queueService.getPendingItems().length).toBe(4);

      // Advance s1-bash-1 with 'session' choice
      const receipt = queueService.advance({
        approvalId: 's1-bash-1',
        choice: 'session',
        resolvedBy: 'lead-dev',
      });

      expect(receipt?.choice).toBe('session');
      expect(receipt?.standingGrantId).toBeTruthy();

      // s1-bash-2 should have been auto-advanced via standing grant
      const autoReceipt = queueService.getReceipt('s1-bash-2');
      expect(autoReceipt).not.toBeNull();
      expect(autoReceipt?.status).toBe('approved');
      expect(autoReceipt?.standingGrantId).toBe(receipt?.standingGrantId);

      // s1-other (different action) and s2-bash-1 (different session) remain pending
      const remaining = queueService.getPendingItems();
      expect(remaining.map((i) => i.approvalId)).toEqual(['s1-other', 's2-bash-1']);

      // New incoming enqueue for bash_exec in session-1 should auto-approve immediately
      const newIncoming = queueService.enqueue({
        approvalId: 's1-bash-3',
        sessionId: 'session-1',
        actionName: 'bash_exec',
        summary: 'Run bash script 3',
      });

      expect(newIncoming.status).toBe('auto_approved');
      expect(newIncoming.standingGrantId).toBe(receipt?.standingGrantId);
      expect(queueService.getReceipt('s1-bash-3')?.status).toBe('approved');
    });

    it('supports standing grants with "always" scope across sessions and allows revocation', () => {
      // Enqueue 2 items in different sessions
      queueService.enqueue({
        approvalId: 'appr-fs-1',
        sessionId: 'session-1',
        actionName: 'read_config',
        summary: 'Read configuration',
      });
      queueService.enqueue({
        approvalId: 'appr-fs-2',
        sessionId: 'session-2',
        actionName: 'read_config',
        summary: 'Read configuration in session 2',
      });

      // Advance with 'always'
      const receipt = queueService.advance({
        approvalId: 'appr-fs-1',
        choice: 'always',
        resolvedBy: 'security-admin',
      });

      expect(receipt?.choice).toBe('always');
      const grantId = receipt!.standingGrantId!;
      expect(grantId).toBeTruthy();

      // appr-fs-2 should be auto-approved even in session-2
      const receipt2 = queueService.getReceipt('appr-fs-2');
      expect(receipt2?.status).toBe('approved');
      expect(receipt2?.standingGrantId).toBe(grantId);

      // Queue is now empty
      expect(queueService.getPendingItems().length).toBe(0);

      // Enqueue in session-3 auto-approves
      const s3Item = queueService.enqueue({
        approvalId: 'appr-fs-3',
        sessionId: 'session-3',
        actionName: 'read_config',
        summary: 'Read config in session 3',
      });
      expect(s3Item.status).toBe('auto_approved');

      // Revoke grant
      const revoked = queueService.revokeStandingGrant(grantId);
      expect(revoked).toBe(true);

      // Subsequent enqueue now requires manual approval again
      const s4Item = queueService.enqueue({
        approvalId: 'appr-fs-4',
        sessionId: 'session-4',
        actionName: 'read_config',
        summary: 'Read config in session 4',
      });
      expect(s4Item.status).toBe('pending');
    });
  });

  describe('Historical Prompt FTS Search', () => {
    it('indexes historical prompts, redacts secrets, and executes search in <200ms without transcripts', () => {
      const prompts: HistoricalPromptRecord[] = [
        {
          promptId: 'prompt-1',
          sessionId: 'session-dev',
          text: 'Deploy the Docker container to the production cluster with key sk-ant-api03-secret1234567890abcdef',
          role: 'user',
          timestamp: '2026-09-17T01:00:00.000Z',
        },
        {
          promptId: 'prompt-2',
          sessionId: 'session-dev',
          text: 'Analyze the memory leak in the WebSocket gateway event listener',
          role: 'user',
          timestamp: '2026-09-17T01:05:00.000Z',
        },
        {
          promptId: 'prompt-3',
          sessionId: 'session-prod',
          text: 'Run database migration rollback for user table indices',
          role: 'user',
          timestamp: '2026-09-17T01:10:00.000Z',
        },
        {
          promptId: 'prompt-4',
          sessionId: 'session-prod',
          text: 'Inspect the Docker container logs for crash loops',
          role: 'user',
          timestamp: '2026-09-17T01:15:00.000Z',
        },
      ];

      const indexedCount = ftsService.indexPromptsBatch(prompts);
      expect(indexedCount).toBe(4);

      // Search for Docker container
      const searchResult = ftsService.searchPrompts('Docker container');

      // Invariants from Phase 17.2 acceptance criteria:
      expect(searchResult.available).toBe(true);
      expect(searchResult.transcriptLoaded).toBe(false); // Does NOT hydrate transcripts from disk
      expect(searchResult.durationMs).toBeLessThan(200); // Sub-200ms latency requirement
      expect(searchResult.hits.length).toBe(2);

      // Verify secret redaction in stored textSnippet
      const hit1 = searchResult.hits.find((h) => h.promptId === 'prompt-1');
      expect(hit1).toBeDefined();
      expect(hit1?.textSnippet).not.toContain('sk-ant-api03-secret1234567890abcdef');
      expect(hit1?.textSnippet).toContain('[redacted-secret]');

      // Search with session filter
      const prodResult = ftsService.searchPrompts('Docker', { sessionId: 'session-prod' });
      expect(prodResult.hits.length).toBe(1);
      expect(prodResult.hits[0].promptId).toBe('prompt-4');
      expect(prodResult.durationMs).toBeLessThan(200);
      expect(prodResult.transcriptLoaded).toBe(false);
    });
  });
});
