'use client';

/**
 * useCanvasDesignExport — the studio panel's client leg of the export chain.
 *
 * The format list is fetched from the route, never hardcoded: a renderer
 * registered on the server appears in the menu with no client change. A
 * failed export surfaces its explanation verbatim - the panel never turns a
 * failure into silence or a bogus download.
 *
 * When a preview surface is visible, the client captures it (html2canvas,
 * the battle-tested capture library) and the renderers embed the snapshot:
 * the deck gains a full-bleed visual slide, the bundle gains snapshot.png.
 * No preview visible, no capture dependency on the user - the snapshot is
 * absent and every export stays content-based, honestly.
 */

import { useCallback, useEffect, useState } from 'react';
import html2canvas from 'html2canvas';

export interface CanvasDesignExportFormat {
  format: string;
  label: string;
  description: string;
}

export interface CanvasDesignExportPayload {
  format: string;
  title: string;
  author?: string;
  markdownText?: string;
  snapshotDataUrl?: string;
}

export interface UseCanvasDesignExportResult {
  formats: CanvasDesignExportFormat[];
  isExporting: boolean;
  exportError: string | null;
  exportAs: (payload: CanvasDesignExportPayload) => Promise<boolean>;
}

const PREVIEW_IFRAME_SELECTORS = [
  'iframe.zv-canvas-code-preview',
  'iframe.zv-canvas-variant-iframe',
];

/**
 * Captures the preview surface the operator is looking at, when there is
 * one on screen. Absence is silent and honest: no visible preview, no
 * snapshot - the export stays content-based.
 */
async function captureVisiblePreview(): Promise<string | null> {
  if (typeof document === 'undefined') {
    return null;
  }
  for (const selector of PREVIEW_IFRAME_SELECTORS) {
    const frame = document.querySelector<HTMLIFrameElement>(selector);
    if (!frame?.contentDocument?.body) {
      continue;
    }
    try {
      const canvas = await html2canvas(frame.contentDocument.body, {
        backgroundColor: null,
        logging: false,
      });
      const dataUrl = canvas.toDataURL('image/png');
      return dataUrl.startsWith('data:image/png;base64,') ? dataUrl : null;
    } catch {
      return null;
    }
  }
  return null;
}

export function useCanvasDesignExport(): UseCanvasDesignExportResult {
  const [formats, setFormats] = useState<CanvasDesignExportFormat[]>([]);
  const [isExporting, setIsExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/web/canvas/export', { headers: { Accept: 'application/json' } })
      .then(async (response) => {
        if (!response.ok) {
          throw new Error('The export format list is unavailable.');
        }
        return (await response.json()) as { formats?: CanvasDesignExportFormat[] };
      })
      .then((data) => {
        if (!cancelled) {
          setFormats(Array.isArray(data.formats) ? data.formats : []);
        }
      })
      .catch(() => {
        // The quick export keeps working without the chain; the menu simply
        // does not offer server formats it cannot honestly deliver.
        if (!cancelled) {
          setFormats([]);
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const exportAs = useCallback(async (payload: CanvasDesignExportPayload): Promise<boolean> => {
    setIsExporting(true);
    setExportError(null);
    try {
      const snapshotDataUrl = await captureVisiblePreview();
      const response = await fetch('/api/web/canvas/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(snapshotDataUrl ? { ...payload, snapshotDataUrl } : payload),
      });
      if (!response.ok) {
        const detail = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(detail?.error ?? `The ${payload.format} export failed.`);
      }
      const blob = await response.blob();
      const fileName = response.headers.get('X-Design-Export-File-Name') ?? `zavorth-export.${payload.format}`;
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = fileName;
      anchor.click();
      URL.revokeObjectURL(url);
      return true;
    } catch (cause) {
      setExportError(cause instanceof Error ? cause.message : `The ${payload.format} export failed.`);
      return false;
    } finally {
      setIsExporting(false);
    }
  }, []);

  return { formats, isExporting, exportError, exportAs };
}
