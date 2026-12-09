import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { jest } from '@jest/globals';
import { envBoolean } from '@zavorth/config/runtimeEnv';
import { parseZavorthCliFlags } from '../../../src/presentation/cli/ZavorthCliCommandHelpers.js';
import { loadChannelGatewayModules } from '../../../src/domain/channels/infrastructure/gateway/loadChannelGatewayModules.js';
import { ZavorthHandoffEnvelopeService } from '../../../src/application/services/ZavorthHandoffEnvelopeService.js';

describe('Onda 1 — Fast Boot, CLI v2 Flags & Handoff Persistence', () => {
  it('parses --resume <id>, --resume (latest), --fork <id>, and --compact flags cleanly', () => {
    const resumeExplicit = parseZavorthCliFlags(['--resume', 'sess-123']);
    expect(resumeExplicit.sessionId).toBe('sess-123');
    expect(resumeExplicit.resumeSessionId).toBe('sess-123');

    const resumeLatest = parseZavorthCliFlags(['--resume']);
    expect(resumeLatest.resumeSessionId).toBe('latest');

    const forked = parseZavorthCliFlags(['--fork', 'sess-base', '--compact']);
    expect(forked.forkFromSessionId).toBe('sess-base');
    expect(forked.sessionId).toContain('sess-base-fork-');
    expect(forked.compactOnStart).toBe(true);
  });

  it('resolves ZAVORTH_FAST_BOOT through the sanctioned runtimeEnv config boundary and --fast CLI flag', () => {
    expect(envBoolean('ZAVORTH_FAST_BOOT', '1')).toBe(true);
    expect(envBoolean('ZAVORTH_FAST_BOOT', '0')).toBe(false);
    parseZavorthCliFlags(['--fast']);
    expect(envBoolean('ZAVORTH_FAST_BOOT')).toBe(true);
  });

  it('supports selective channel loading via onlyIds without failing on unknown ids', async () => {
    await expect(
      loadChannelGatewayModules({ onlyIds: ['nonexistent-fast-boot-channel'] }),
    ).resolves.toBeUndefined();
  });

  it('builds and persists a handoff envelope cleanly on compaction/handoff', () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-onda1-handoff-'));
    try {
      const handoffService = new ZavorthHandoffEnvelopeService();
      const envelope = handoffService.buildEnvelope({
        sessionId: 'sess-onda1',
        sourceSurface: 'cli',
        targetSurface: 'desktop',
        objective: 'Preserve compacted context across surfaces',
      });
      const persistedPath = handoffService.persistApprovedEnvelope('sess-onda1', envelope, tempDir);
      expect(persistedPath).toContain('sess-onda1.json');
      expect(fs.existsSync(persistedPath)).toBe(true);
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });
});
