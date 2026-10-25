'use client';

/**
 * useCanvasDesignExport — the studio panel's client leg of the export chain.
 *
 * The format list is fetched from the route, never hardcoded: a renderer
 * registered on the server appears in the menu with no client change. A
 * failed export surfaces its explanation verbatim - the panel never turns a
 * failure into silence or a bogus download.
 */

import { useCallback, useEffect, useState } from 'react';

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
}

export interface UseCanvasDesignExportResult {
  formats: CanvasDesignExportFormat[];
  isExporting: boolean;
  exportError: string | null;
  exportAs: (payload: CanvasDesignExportPayload) => Promise<boolean>;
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
      const response = await fetch('/api/web/canvas/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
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
