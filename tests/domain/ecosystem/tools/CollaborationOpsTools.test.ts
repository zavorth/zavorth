import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import {
  ParticipantManageTool,
  ShareLinkManageTool,
  TranscriptManageTool,
  SystemUpgradeTool,
  EnvironmentDiscoverTool,
  ContextDiagnosticsTool,
} from '../../../../src/domain/ecosystem/tools/CollaborationOpsTools.js';
import { ParticipantIdentityService } from '../../../../src/domain/channels/application/identity/ParticipantIdentityService.js';
import { ShareLinkGatewayService } from '../../../../src/domain/workspace/sharing/ShareLinkGatewayService.js';
import { TranscriptLibraryService } from '../../../../src/domain/sessions/transcripts/TranscriptLibraryService.js';
import { SafeUpgradeService } from '../../../../src/domain/workspace/maintenance/SafeUpgradeService.js';
import { EnvironmentDiscoveryService } from '../../../../src/domain/workspace/onboarding/EnvironmentDiscoveryService.js';
import { ContextPressureTelemetryService } from '../../../../src/domain/observability/diagnostics/ContextPressureTelemetryService.js';

describe('Collaboration & Operations Native Tools', () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-collab-ops-test-'));
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('ParticipantManageTool registers and attributes turns', async () => {
    const service = new ParticipantIdentityService({ storageDir: tempDir });
    const tool = new ParticipantManageTool(service);

    const reg = await tool.execute({
      action: 'register',
      platform: 'telegram',
      chatId: 'chat-99',
      userId: 'user-77',
      displayName: 'Captain Kirk',
    });
    expect(reg.success).toBe(true);

    const attr = await tool.execute({
      action: 'attribute',
      platform: 'telegram',
      chatId: 'chat-99',
      userId: 'user-77',
      rawText: 'Beam me up!',
      isGroup: true,
    });
    expect(attr.success).toBe(true);
    expect((attr.data as { attributedText: string }).attributedText).toBe('[Captain Kirk]: Beam me up!');
  });

  it('ShareLinkManageTool creates and revokes share links', async () => {
    const service = new ShareLinkGatewayService({ storageDir: tempDir });
    const tool = new ShareLinkManageTool(service);

    const created = await tool.execute({
      action: 'create',
      kind: 'session',
      targetId: 'sess-123',
      payload: { notes: 'Launch sequence' },
    });
    expect(created.success).toBe(true);
    const token = (created.data as { token: string }).token;
    expect(token).toMatch(/^zshare_/);

    const got = await tool.execute({ action: 'get', token });
    expect(got.success).toBe(true);

    const revoked = await tool.execute({ action: 'revoke', token });
    expect(revoked.success).toBe(true);
  });

  it('TranscriptManageTool indexes and searches transcripts', async () => {
    const service = new TranscriptLibraryService({ storageDir: tempDir });
    service.appendTurn('sess-xyz', { senderName: 'Spock', content: 'Fascinating logic.' }, { content: 'Indeed.' });
    const tool = new TranscriptManageTool(service);

    const searchRes = await tool.execute({ action: 'search', query: 'Fascinating' });
    expect(searchRes.success).toBe(true);
    expect((searchRes.data as { count: number }).count).toBe(1);
  });

  it('SystemUpgradeTool performs rehearsal', async () => {
    const service = new SafeUpgradeService({ storageDir: tempDir });
    const tool = new SystemUpgradeTool(service);

    const rehearsal = await tool.execute({ action: 'rehearse', targetVersion: '2.5.0' });
    expect(rehearsal.success).toBe(true);
  });

  it('EnvironmentDiscoverTool returns report', async () => {
    const service = new EnvironmentDiscoveryService();
    const tool = new EnvironmentDiscoverTool(service);

    const report = await tool.execute({});
    expect(report.success).toBe(true);
    expect((report.data as { overallScore: number }).overallScore).toBeGreaterThanOrEqual(20);
  });

  it('ContextDiagnosticsTool records turns and checks pressure', async () => {
    const service = new ContextPressureTelemetryService({ storageDir: tempDir, defaultMaxTokens: 5000 });
    const tool = new ContextDiagnosticsTool(service);

    const turnRes = await tool.execute({
      action: 'record_turn',
      sessionId: 'sess-diag',
      inputTokens: 4000,
      outputTokens: 500,
    });
    expect(turnRes.success).toBe(true);
    expect((turnRes.data as { pressureTier: string }).pressureTier).toBe('critical');
  });
});
