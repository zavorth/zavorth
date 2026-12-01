import { describe, expect, it, vi, beforeEach } from 'vitest';
import {
  buildCompactWorkspaceAttachmentPreview,
  buildSmartPasteAttachment,
  deriveSmartAttachmentFilename,
  detectPastedContentFormat,
  shouldConvertPasteToAttachment,
} from '../smartPasteAttachment';
import { desktopBridge } from '@/core/bridge/DesktopBridge';

describe('smartPasteAttachment', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('converts pastes above character or line thresholds and keeps short text inline', () => {
    expect(shouldConvertPasteToAttachment('short hello world')).toBe(false);
    expect(shouldConvertPasteToAttachment('a'.repeat(2000))).toBe(true);
    expect(shouldConvertPasteToAttachment(Array.from({ length: 36 }, (_, i) => `line ${i}`).join('\n'))).toBe(true);
  });

  it('detects JSON, diff, log, and Markdown formats accurately', () => {
    expect(detectPastedContentFormat('{"name":"zavorth","ok":true}')).toEqual({
      extension: 'json',
      mimeType: 'application/json',
    });
    expect(detectPastedContentFormat('diff --git a/a.ts b/a.ts\n--- a/a.ts\n+++ b/a.ts')).toEqual({
      extension: 'diff',
      mimeType: 'text/x-diff',
    });
    expect(
      detectPastedContentFormat(
        [
          '2026-11-30T00:01:00Z started',
          '2026-11-30T00:01:01Z connected',
          '2026-11-30T00:01:02Z warning',
          '2026-11-30T00:01:03Z done',
        ].join('\n'),
      ),
    ).toEqual({
      extension: 'log',
      mimeType: 'text/plain',
    });
    expect(detectPastedContentFormat('# Architecture Notes\nThis is markdown prose.')).toEqual({
      extension: 'md',
      mimeType: 'text/markdown',
    });
  });

  it('derives clean slugs from headings or preferred titles', () => {
    const md = detectPastedContentFormat('# Architecture Roadmap');
    expect(deriveSmartAttachmentFilename('# Architecture Roadmap\nDetails...', md)).toBe(
      'architecture-roadmap.md',
    );
    expect(deriveSmartAttachmentFilename('body', md, 'Features overview | GrapheneOS')).toBe(
      'features-overview-grapheneos.md',
    );
  });

  it('persists large pastes to workspace for on-demand token-saving reads when workspace is active', async () => {
    const writeSpy = vi.spyOn(desktopBridge, 'workspaceWriteFile').mockResolvedValue({
      path: 'C:\\DEV WORKSPACE\\demo\\.zavorth\\attachments\\system-spec.md',
      relativePath: '.zavorth/attachments/system-spec.md',
      size: 3028,
    });
    const largeText = ['# System Spec', '## Auth', '## Storage', 'x'.repeat(3000)].join('\n');

    const result = await buildSmartPasteAttachment({
      text: largeText,
      workspacePath: 'C:\\DEV WORKSPACE\\demo',
    });

    expect(writeSpy).toHaveBeenCalledTimes(1);
    expect(result.savedToWorkspace).toBe(true);
    expect(result.attachment.filePath).toContain('.zavorth\\attachments\\');
    expect(result.attachment.filePath).toMatch(/system-spec\.md$/);
    expect(result.attachment.previewText).toContain('read on demand with file tools');
    expect(result.attachment.previewText).toContain('Sections: System Spec | Auth | Storage');
    expect((result.attachment.previewText ?? '').length).toBeLessThan(700);
  });

  it('persists large pastes to Electron session-attachments when no workspace is open', async () => {
    vi.spyOn(desktopBridge, 'saveSessionAttachment').mockResolvedValue({
      ok: true,
      filePath: 'C:\\Users\\demo\\AppData\\Roaming\\Zavorth\\session-attachments\\s1\\notes.md',
    });
    const text = '# Notes\n' + 'hello '.repeat(500);
    const result = await buildSmartPasteAttachment({ text, sessionId: 's1' });

    expect(result.savedToWorkspace).toBe(true);
    expect(result.attachment.filePath).toContain('session-attachments');
    expect(result.attachment.previewText).toContain('read on demand with file tools');
  });

  it('degrades gracefully to inline previewText when neither workspace nor Electron IPC is available', async () => {
    vi.spyOn(desktopBridge, 'saveSessionAttachment').mockResolvedValue({
      ok: false,
      error: 'Electron IPC unavailable',
    });
    const text = 'hello '.repeat(500);
    const result = await buildSmartPasteAttachment({ text });

    expect(result.savedToWorkspace).toBe(false);
    expect(result.attachment.filePath).toBeUndefined();
    expect(result.attachment.previewText).toBe(text);
  });

  it('includes sourceUrl in compact workspace preview for browser page attachments', () => {
    const preview = buildCompactWorkspaceAttachmentPreview({
      filePath: '/repo/.zavorth/attachments/page.md',
      text: '# GrapheneOS\nPrivacy OS',
      sourceUrl: 'https://grapheneos.org/features',
    });
    expect(preview).toContain('Source URL: https://grapheneos.org/features');
  });
});
