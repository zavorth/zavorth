import { describe, expect, it, vi } from 'vitest';
import type { DesignExportRequest, DesignExportResult } from '@zavorth/gateway-client-core';
import {
  decodeStudioDesignExport,
  decodeStudioDesignFormats,
  downloadStudioDesignArtifact,
  requestStudioDesignDownload,
  studioBufferToExportText,
  studioExportTitle,
  type StudioDesignDownloadEnvironment,
  type StudioDesignExportFormat,
} from '../src/core/studio/StudioDesignExport';

const liveFormat: StudioDesignExportFormat = {
  format: 'pdf',
  label: 'PDF document',
  description: 'Render the active design as a PDF document.',
};

const successfulExport = {
  ok: true as const,
  format: 'pdf',
  fileName: 'draft.pdf',
  mimeType: 'application/pdf',
  byteLength: 5,
  base64: 'aGVsbG8=',
  exportedAt: '2026-11-22T12:00:00.000Z',
};

describe('Studio design export boundary', () => {
  it('accepts only a complete, unique live format registry answer', () => {
    expect(decodeStudioDesignFormats({ formats: [liveFormat] })).toEqual({
      ok: true,
      formats: [liveFormat],
    });

    expect(decodeStudioDesignFormats({ formats: [] })).toMatchObject({ ok: false });
    expect(decodeStudioDesignFormats({ formats: [{ format: 'pdf' }] })).toMatchObject({ ok: false });
    expect(decodeStudioDesignFormats({ formats: [liveFormat, liveFormat] })).toMatchObject({ ok: false });
    expect(decodeStudioDesignFormats({ formats: [{ ...liveFormat, format: 'Not A Slug' }] })).toMatchObject({
      ok: false,
    });
  });

  it('decodes a matching artifact and rejects rejected, malformed, empty, or mismatched answers', () => {
    const decoded = decodeStudioDesignExport(successfulExport, 'pdf');
    expect(decoded.ok).toBe(true);
    if (decoded.ok) {
      expect(decoded.artifact.fileName).toBe('draft.pdf');
      expect(decoded.artifact.byteLength).toBe(5);
      expect(decoded.artifact.blob.type).toBe('application/pdf');
    }

    expect(decodeStudioDesignExport({ ok: false, error: 'Renderer refused.' }, 'pdf'))
      .toEqual({ ok: false, error: 'Renderer refused.' });
    expect(decodeStudioDesignExport({ ...successfulExport, base64: 'not base64!' }, 'pdf'))
      .toMatchObject({ ok: false });
    expect(decodeStudioDesignExport({ ...successfulExport, base64: '' }, 'pdf'))
      .toMatchObject({ ok: false });
    expect(decodeStudioDesignExport({ ...successfulExport, byteLength: 4 }, 'pdf'))
      .toMatchObject({ ok: false });
    expect(decodeStudioDesignExport(successfulExport, 'pptx'))
      .toMatchObject({ ok: false });
  });

  it('creates a real download anchor and always releases the object URL', () => {
    const anchor = document.createElement('a');
    const click = vi.spyOn(anchor, 'click').mockImplementation(() => undefined);
    const revokeObjectURL = vi.fn();
    const environment: StudioDesignDownloadEnvironment = {
      createObjectURL: vi.fn(() => 'blob:studio-export'),
      revokeObjectURL,
      createAnchor: () => {
        document.body.appendChild(anchor);
        return anchor;
      },
    };

    downloadStudioDesignArtifact(
      {
        blob: new Blob(['hello'], { type: 'application/pdf' }),
        fileName: 'draft.pdf',
        format: 'pdf',
        byteLength: 5,
      },
      environment,
    );

    expect(click).toHaveBeenCalledOnce();
    expect(anchor.getAttribute('href')).toBe('blob:studio-export');
    expect(anchor.download).toBe('draft.pdf');
    expect(anchor.isConnected).toBe(false);
    expect(revokeObjectURL).toHaveBeenCalledExactlyOnceWith('blob:studio-export');
  });

  it('forwards the active-buffer request and downloads only after strict decoding succeeds', async () => {
    const request: DesignExportRequest = {
      format: 'pdf',
      title: 'draft',
      markdownText: 'Hello & welcome',
    };
    const exportDesign = vi.fn(async () => successfulExport);
    const anchor = document.createElement('a');
    const click = vi.spyOn(anchor, 'click').mockImplementation(() => undefined);
    const createAnchor = vi.fn(() => {
      document.body.appendChild(anchor);
      return anchor;
    });

    const result = await requestStudioDesignDownload(
      { exportDesign },
      request,
      [liveFormat],
      {
        createObjectURL: vi.fn(() => 'blob:studio-export'),
        revokeObjectURL: vi.fn(),
        createAnchor,
      },
    );

    expect(result).toEqual({ ok: true, fileName: 'draft.pdf', byteLength: 5 });
    expect(exportDesign).toHaveBeenCalledExactlyOnceWith(request);
    expect(createAnchor).toHaveBeenCalledOnce();
    expect(click).toHaveBeenCalledOnce();
  });

  it('fails closed without creating an anchor when export is unavailable or refused', async () => {
    const createAnchor = vi.fn();
    const environment: StudioDesignDownloadEnvironment = {
      createObjectURL: vi.fn(() => 'blob:studio-export'),
      revokeObjectURL: vi.fn(),
      createAnchor,
    };
    const request: DesignExportRequest = {
      format: 'pdf',
      title: 'draft',
      markdownText: 'Hello',
    };

    await expect(requestStudioDesignDownload(null, request, [liveFormat], environment))
      .resolves.toMatchObject({ ok: false });

    const exportDesign = vi.fn(async () => ({ ok: false as const, error: 'Renderer refused.' }));
    await expect(requestStudioDesignDownload({ exportDesign }, request, [], environment))
      .resolves.toMatchObject({ ok: false });
    await expect(requestStudioDesignDownload({ exportDesign }, request, [liveFormat], environment))
      .resolves.toEqual({ ok: false, error: 'Renderer refused.' });

    expect(exportDesign).toHaveBeenCalledOnce();
    expect(createAnchor).not.toHaveBeenCalled();
  });

  it('never creates a download for malformed, empty, or mismatched artifacts', async () => {
    const request: DesignExportRequest = {
      format: 'pdf',
      title: 'draft',
      markdownText: 'Hello',
    };
    const invalidPayloads: readonly DesignExportResult[] = [
      { ...successfulExport, base64: 'not base64!' },
      { ...successfulExport, base64: '', byteLength: 0 },
      { ...successfulExport, byteLength: 4 },
    ];

    for (const payload of invalidPayloads) {
      const createObjectURL = vi.fn(() => 'blob:studio-export');
      const createAnchor = vi.fn();
      const exportDesign = vi.fn(async () => payload);

      await expect(requestStudioDesignDownload(
        { exportDesign },
        request,
        [liveFormat],
        {
          createObjectURL,
          revokeObjectURL: vi.fn(),
          createAnchor,
        },
      )).resolves.toMatchObject({ ok: false });

      expect(createObjectURL).not.toHaveBeenCalled();
      expect(createAnchor).not.toHaveBeenCalled();
    }
  });

  it('releases the object URL and removes the anchor when the browser click fails', () => {
    const anchor = document.createElement('a');
    vi.spyOn(anchor, 'click').mockImplementation(() => {
      throw new Error('Browser refused the download.');
    });
    const revokeObjectURL = vi.fn();
    const environment: StudioDesignDownloadEnvironment = {
      createObjectURL: vi.fn(() => 'blob:studio-export'),
      revokeObjectURL,
      createAnchor: () => {
        document.body.appendChild(anchor);
        return anchor;
      },
    };

    expect(() => downloadStudioDesignArtifact(
      {
        blob: new Blob(['hello'], { type: 'application/pdf' }),
        fileName: 'draft.pdf',
        format: 'pdf',
        byteLength: 5,
      },
      environment,
    )).toThrow('Browser refused the download.');

    expect(anchor.isConnected).toBe(false);
    expect(revokeObjectURL).toHaveBeenCalledExactlyOnceWith('blob:studio-export');
  });

  it('extracts active HTML and SVG text and decodes entities without producing a screenshot', () => {
    const amp = String.fromCharCode(38);
    expect(
      studioBufferToExportText(
        `<style>.x{color:red}</style><script>alert(1)</script><h1>Tom ${amp}amp; Jerry</h1><p>${amp}quot;Hi${amp}quot; ${amp}#39;there${amp}#39;</p>`,
        'html',
      ),
    ).toBe('Tom & Jerry\n"Hi" \'there\'');

    expect(studioBufferToExportText('<svg><text>Vector & text</text></svg>', 'svg'))
      .toBe('Vector & text');
    expect(studioBufferToExportText('# Active markdown', 'markdown')).toBe('# Active markdown');
    expect(studioExportTitle('draft.html')).toBe('draft');
  });
});
