import React, { useState, useMemo, useEffect } from 'react';
import { useTranslator } from '@zavorth/ui';
import {
  IconDownload,
  IconMaximize,
  IconMinimize,
  IconFileText,
  IconAlertCircle,
} from '@tabler/icons-react';

export interface StudioPdfViewerProps {
  readonly fileName: string;
  readonly content?: string | undefined;
  readonly binaryData?: Uint8Array | undefined;
  readonly onClose?: (() => void) | undefined;
}

const PDF_MAGIC_PREFIX = '%PDF-';

function hasPdfHeader(bytes: Uint8Array): boolean {
  if (bytes.length < 5) return false;
  const header = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3], bytes[4]);
  return header === PDF_MAGIC_PREFIX;
}

function resolvePdfBytes(binaryData?: Uint8Array, content?: string): Uint8Array | null {
  if (binaryData && binaryData.length > 0 && hasPdfHeader(binaryData)) {
    return binaryData;
  }
  if (!content) return null;

  const trimmed = content.trim();
  if (trimmed.startsWith('data:application/pdf;base64,')) {
    try {
      const b64 = trimmed.slice('data:application/pdf;base64,'.length);
      const raw = atob(b64);
      const bytes = new Uint8Array(raw.length);
      for (let i = 0; i < raw.length; i += 1) {
        bytes[i] = raw.charCodeAt(i);
      }
      return hasPdfHeader(bytes) ? bytes : null;
    } catch {
      return null;
    }
  }

  if (trimmed.startsWith(PDF_MAGIC_PREFIX)) {
    const bytes = new Uint8Array(trimmed.length);
    for (let i = 0; i < trimmed.length; i += 1) {
      bytes[i] = trimmed.charCodeAt(i) & 0xff;
    }
    return bytes;
  }

  return null;
}

/**
 * Native Chromium/Electron Blob-URL PDF viewer with strict `%PDF-` header validation.
 * Never fabricates placeholder document text when valid PDF bytes are unavailable.
 */
export const StudioPdfViewer: React.FC<StudioPdfViewerProps> = ({
  fileName,
  content = '',
  binaryData,
}) => {
  const t = useTranslator();
  const [isFullScreen, setIsFullScreen] = useState(false);

  const pdfBytes = useMemo(() => resolvePdfBytes(binaryData, content), [binaryData, content]);
  const [blobUrl, setBlobUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!pdfBytes) {
      setBlobUrl(null);
      return;
    }
    const blob = new Blob([pdfBytes.slice().buffer], { type: 'application/pdf' });
    const objectUrl = URL.createObjectURL(blob);
    setBlobUrl(objectUrl);
    return () => {
      URL.revokeObjectURL(objectUrl);
    };
  }, [pdfBytes]);

  const byteSizeKb = pdfBytes ? Math.max(1, Math.round(pdfBytes.byteLength / 1024)) : null;

  const handleDownload = () => {
    if (!blobUrl) return;
    const anchor = document.createElement('a');
    anchor.href = blobUrl;
    anchor.download = fileName.endsWith('.pdf') ? fileName : `${fileName}.pdf`;
    anchor.click();
  };

  return (
    <div
      data-testid="studio-pdf-viewer"
      className={`flex-1 flex flex-col overflow-hidden bg-zv-code text-zv-primary ${
        isFullScreen ? 'fixed inset-0 z-50' : 'relative'
      }`}
    >
      <header className="h-9 px-3 bg-zv-sunken border-b border-zv-line flex items-center justify-between text-[11.5px] select-none shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <IconFileText size={14} className="text-zv-danger shrink-0" />
          <span className="truncate font-medium text-zv-primary">{fileName}</span>
          {byteSizeKb !== null && (
            <span className="text-[10px] font-mono text-zv-muted shrink-0">{byteSizeKb} KB</span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {blobUrl && (
            <button
              type="button"
              onClick={handleDownload}
              className="h-6 px-2 rounded-md bg-zv-raised border border-zv-line text-[11px] text-zv-secondary hover:text-zv-primary hover:bg-zv-hover flex items-center gap-1 transition-colors cursor-pointer"
              title="Download PDF"
            >
              <IconDownload size={12} />
              <span>{t('onboarding.steps.provider.capPdf')}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setIsFullScreen((prev) => !prev)}
            className="size-7 rounded-md flex items-center justify-center text-zv-muted hover:bg-zv-raised hover:text-zv-primary transition-colors cursor-pointer"
            title={isFullScreen ? 'Exit Full Screen' : 'Full Screen'}
            aria-label={isFullScreen ? 'Exit Full Screen' : 'Full Screen'}
          >
            {isFullScreen ? <IconMinimize size={13} /> : <IconMaximize size={13} />}
          </button>
        </div>
      </header>

      <div className="flex-1 flex flex-col min-h-0 bg-zv-code">
        {blobUrl ? (
          <iframe
            data-testid="studio-pdf-iframe"
            src={`${blobUrl}#toolbar=1&navpanes=0`}
            title={fileName}
            className="w-full h-full border-none bg-zv-canvas"
          />
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center gap-2 p-8 text-center text-zv-muted">
            <IconAlertCircle size={22} className="text-zv-muted" />
            <p className="text-[13px] font-medium text-zv-primary">{fileName}</p>
            <p className="text-[11.5px] max-w-sm leading-relaxed">
              No valid binary PDF stream was loaded for this file. Open a local PDF file from the workspace to render it natively.
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
