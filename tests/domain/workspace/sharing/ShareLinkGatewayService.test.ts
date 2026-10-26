import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import { ShareLinkGatewayService } from '../../../../src/domain/workspace/sharing/ShareLinkGatewayService.js';
import { VaultAuditReceiptService } from '../../../../src/domain/security/vault/VaultAuditReceiptService.js';

describe('ShareLinkGatewayService', () => {
  let tempDir: string;
  let service: ShareLinkGatewayService;
  let receiptService: VaultAuditReceiptService;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-sharing-test-'));
    receiptService = new VaultAuditReceiptService({ storageDir: path.join(tempDir, 'receipts') });
    service = new ShareLinkGatewayService({
      storageDir: path.join(tempDir, 'shares'),
      receiptService,
    });
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('creates share links with secure tokens and validates access', () => {
    const share = service.createShareLink({
      kind: 'session',
      targetId: 'session-xyz',
      payload: { summary: 'Research on Quantum Computing' },
      label: 'Public Research Summary',
      expiresInHours: 24,
    });

    expect(share.token).toMatch(/^zshare_/);
    expect(share.expiresAt).toBeDefined();
    expect(share.accessCount).toBe(0);

    const access = service.getShareLink(share.token);
    expect(access.valid).toBe(true);
    expect(access.share?.accessCount).toBe(1);
    expect(access.share?.payload.summary).toBe('Research on Quantum Computing');
  });

  it('enforces revocation immediately', () => {
    const share = service.createShareLink({
      kind: 'transcript',
      targetId: 'transcript-100',
      payload: { turns: 12 },
    });

    const accessBefore = service.getShareLink(share.token);
    expect(accessBefore.valid).toBe(true);

    const revoked = service.revoke(share.id, 'operator-admin');
    expect(revoked).toBe(true);

    const accessAfter = service.getShareLink(share.token);
    expect(accessAfter.valid).toBe(false);
    expect(accessAfter.reason).toBe('revoked');
  });

  it('rejects expired share links', () => {
    // Simulated time
    let currentTime = new Date('2026-09-12T10:00:00Z');
    const timeService = new ShareLinkGatewayService({
      storageDir: path.join(tempDir, 'shares-time'),
      receiptService,
      now: () => currentTime,
    });

    const share = timeService.createShareLink({
      kind: 'artifact',
      targetId: 'artifact-chart',
      payload: { type: 'chart' },
      expiresInHours: 1, // Expires at 11:00:00Z
    });

    // Advance 2 hours
    currentTime = new Date('2026-09-12T12:00:00Z');
    const access = timeService.getShareLink(share.token);
    expect(access.valid).toBe(false);
    expect(access.reason).toBe('expired');
  });
});
