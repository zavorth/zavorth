import DatabaseLib from 'better-sqlite3';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { verifyChainIntegrity } from '../../../../../src/domain/execution/infrastructure/proof/AuditHashChain.js';
import { ChainedAuditLog } from '../../../../../src/domain/execution/infrastructure/proof/ChainedAuditLog.js';
import { SqliteAuditChainStore } from '../../../../../src/domain/execution/infrastructure/proof/SqliteAuditChainStore.js';

const SIGNING_KEY = 'k'.repeat(64);

function tempDbPath(): string {
  return path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-audit-')), 'audit.db');
}

function buildLog(dbPath: string, nowIso = '2026-10-16T12:00:00.000Z'): ChainedAuditLog {
  return new ChainedAuditLog({
    store: new SqliteAuditChainStore(dbPath),
    signingKey: () => SIGNING_KEY,
    now: () => new Date(nowIso),
  });
}

describe('ChainedAuditLog (Phase 5 unified trail)', () => {
  it('detects surgical fraud: 1 flipped byte in event #3 breaks the chain exactly there', async () => {
    const dbPath = tempDbPath();
    const log = buildLog(dbPath);
    for (let index = 1; index <= 10; index += 1) {
      log.chainAppend({
        eventType: 'tool.call',
        workspaceId: 'ws-a',
        lineage: ['root'],
        data: { note: `event-${index}` },
      });
    }
    log.close();

    const raw = new DatabaseLib(dbPath);
    try {
      const row = raw.prepare('SELECT event_json FROM audit_chain WHERE sequence = 3').get() as {
        event_json: string;
      };
      const marker = 'event-3';
      const at = row.event_json.indexOf(marker);
      expect(at).toBeGreaterThan(-1);
      const forged = `${row.event_json.slice(0, at)}X${row.event_json.slice(at + 1)}`;
      raw.prepare('UPDATE audit_chain SET event_json = ? WHERE sequence = 3').run(forged);
    } finally {
      raw.close();
    }

    const audit = buildLog(dbPath);
    try {
      const report = await audit.verifyChainIntegrity();
      expect(report.valid).toBe(false);
      expect(report.brokenAtSequence).toBe(3);
    } finally {
      audit.close();
    }
  });

  it('chains a full lifecycle uninterrupted: mandate -> envelope -> call -> receipt', async () => {
    const log = buildLog(tempDbPath());
    try {
      log.chainAppend({ eventType: 'mandate.proposed', workspaceId: 'ws-a', lineage: ['root'], data: { mandateId: 'm-1' } });
      log.chainAppend({ eventType: 'envelope.issued', workspaceId: 'ws-a', lineage: ['root'], data: { approvalId: 'a-1' } });
      log.chainAppend({ eventType: 'tool.call', workspaceId: 'ws-a', lineage: ['root', 'child'], data: { tool: 'read_file' } });
      log.chainAppend({ eventType: 'execution.receipt', workspaceId: 'ws-a', lineage: ['root', 'child'], data: { ok: true } });
      const chain = log.listChain();
      expect(chain).toHaveLength(4);
      expect(chain.map((entry) => entry.sequence)).toEqual([1, 2, 3, 4]);
      for (let index = 1; index < chain.length; index += 1) {
        expect(chain[index].prevHash).toBe(chain[index - 1].entryHash);
      }
      expect((await log.verifyChainIntegrity()).valid).toBe(true);
      const projections = log.projectToReadModels();
      expect(projections).toHaveLength(4);
      expect(projections[0].title).toContain('mandate.proposed');
    } finally {
      log.close();
    }
  });

  it('never persists plaintext secrets: DLP sanitizes before hashing', async () => {
    const dbPath = tempDbPath();
    const log = buildLog(dbPath);
    const secret = 'sk-live-abcdef1234567890';
    const keyBlock = '-----BEGIN RSA PRIVATE KEY-----\nMIIBOgIBAAJBAKq7\n-----END RSA PRIVATE KEY-----';
    try {
      log.chainAppend({
        eventType: 'tool.call',
        workspaceId: 'ws-a',
        data: { config: `OPENAI_API_KEY=${secret}`, key: keyBlock },
      });
      log.flush();
      const raw = new DatabaseLib(dbPath);
      try {
        const rows = raw.prepare('SELECT event_json FROM audit_chain').all() as Array<{ event_json: string }>;
        expect(rows).toHaveLength(1);
        expect(rows[0].event_json).not.toContain(secret);
        expect(rows[0].event_json).not.toContain('MIIBOgIBAAJBAKq7');
        expect(rows[0].event_json).toContain('OPENAI_API_KEY=');
      } finally {
        raw.close();
      }
      expect((await log.verifyChainIntegrity()).valid).toBe(true);
    } finally {
      log.close();
    }
  });

  it('guarantees durability on close: buffered appends survive session end', async () => {
    const dbPath = tempDbPath();
    const writer = buildLog(dbPath);
    writer.chainAppend({ eventType: 'tool.call', workspaceId: 'ws-a', data: {} });
    writer.chainAppend({ eventType: 'tool.call', workspaceId: 'ws-a', data: {} });
    writer.chainAppend({ eventType: 'tool.call', workspaceId: 'ws-a', data: {} });
    writer.close();
    const reader = buildLog(dbPath);
    try {
      expect(reader.listChain()).toHaveLength(3);
      expect((await reader.verifyChainIntegrity()).valid).toBe(true);
    } finally {
      reader.close();
    }
  });

  it('rejects forged HMAC signatures', async () => {
    const log = buildLog(tempDbPath());
    try {
      log.chainAppend({ eventType: 'tool.call', workspaceId: 'ws-a', data: {} });
      const chain = log.listChain();
      const forged = [{ ...chain[0], signature: '00'.repeat(32) }];
      expect(verifyChainIntegrity(forged, SIGNING_KEY).valid).toBe(false);
      expect(verifyChainIntegrity(forged, SIGNING_KEY).brokenAtSequence).toBe(1);
    } finally {
      log.close();
    }
  });
});
