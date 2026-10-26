/**
 * Behavior contracts for the governance tools (Connection 3).
 *
 * receipt_audit queries the receipt journal deterministically — no LLM
 * hallucination, every fact cites a receipt. capability_update does
 * backup-first update and rollback. The wiring module produces valid
 * ToolDefinitions with handlers that route to the right services.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  createReceiptAuditToolDefinition,
  createCapabilityUpdateToolDefinition,
  executeReceiptAudit,
  executeCapabilityUpdate,
} from '../../../src/shared/runtime/agent/tools/GovernanceTools.js';
import {
  wireInquiryTools,
  RECEIPT_AUDIT_TOOL_NAME,
  CAPABILITY_UPDATE_TOOL_NAME,
} from '../../../src/shared/runtime/agent/tools/InquireDecisionToolWiring.js';

function makeJournal(entries: Array<Record<string, unknown>>): string {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'govtools-'));
  const zavorthHome = path.join(home, '.zavorth');
  fs.mkdirSync(zavorthHome, { recursive: true });
  const journalPath = path.join(zavorthHome, 'approval-receipts.jsonl');
  fs.writeFileSync(journalPath, entries.map((e) => JSON.stringify(e)).join('\n'), 'utf8');
  return home;
}

describe('receipt_audit tool', () => {
  it('has a ToolDefinition with name, description and required params', () => {
    const def = createReceiptAuditToolDefinition();
    expect(def.name).toBe('receipt_audit');
    expect(def.description).toContain('receipt');
    expect(def.parameters.required).toContain('since');
  });

  it('returns JSON with receipts and summary', () => {
    const home = makeJournal([
      { receiptId: 'r1', actionName: 'google-mail.readRecent', resolvedBy: 'allow', resolvedAt: '2026-09-27T10:00:00.000Z' },
      { receiptId: 'r2', actionName: 'workspace.write', resolvedBy: 'deny', resolvedAt: '2026-09-27T11:00:00.000Z' },
    ]);
    process.env.ZAVORTH_HOME = home;
    const result = JSON.parse(executeReceiptAudit({ since: '2026-09-27T00:00:00.000Z', until: '2026-09-28T00:00:00.000Z' }));
    expect(result.summary.totalReceipts).toBe(2);
    expect(result.receipts).toHaveLength(2);
    delete process.env.ZAVORTH_HOME;
  });

  it('returns error JSON on invalid args', () => {
    const result = JSON.parse(executeReceiptAudit({ since: '' }));
    expect(result.error).toContain('Invalid audit query');
  });
});

describe('capability_update tool', () => {
  it('has a ToolDefinition with name, description and required params', () => {
    const def = createCapabilityUpdateToolDefinition();
    expect(def.name).toBe('capability_update');
    expect(def.parameters.required).toContain('action');
    expect(def.parameters.required).toContain('capabilityId');
  });

  it('returns error JSON on invalid args', () => {
    const result = JSON.parse(executeCapabilityUpdate({ action: 'random' }));
    expect(result.error).toBeTruthy();
  });
});

describe('wireInquiryTools', () => {
  it('produces 3 wired tools with definitions and handlers', () => {
    const tools = wireInquiryTools({ subjectId: 'op', workspaceId: 'ws' });
    expect(tools).toHaveLength(3);
    expect(tools[0].definition.name).toBe('ask_user');
    expect(tools[1].definition.name).toBe(RECEIPT_AUDIT_TOOL_NAME);
    expect(tools[2].definition.name).toBe(CAPABILITY_UPDATE_TOOL_NAME);
    for (const tool of tools) {
      expect(typeof tool.handler).toBe('function');
      expect(tool.definition.parameters.type).toBe('object');
    }
  });
});
