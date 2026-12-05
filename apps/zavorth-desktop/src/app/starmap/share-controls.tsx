import { useState } from 'react';
import { useTranslator } from '@zavorth/ui';
import { IconCheck, IconCopy, IconUpload, IconX } from '@tabler/icons-react';
import type { StarmapGraph } from '@/core/starmap/StarmapContracts';
import { decodeShareCode, encodeShareCode } from './share-code';

interface ShareControlsProps {
  readonly graph: StarmapGraph;
  readonly imported: boolean;
  readonly onImport: (next: StarmapGraph) => void;
  readonly onResetMap: () => void;
}

export function ShareControls({ graph, imported, onImport, onResetMap }: ShareControlsProps) {
  const t = useTranslator();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState('');
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const openModal = () => {
    setValue(encodeShareCode(graph));
    setError(null);
    setOpen(true);
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const handleLoad = () => {
    try {
      const next = decodeShareCode(value);
      onImport(next);
      setOpen(false);
    } catch {
      setError(t('starmap.share.invalid'));
    }
  };

  return (
    <>
      <div className="flex items-center gap-1.5">
        {imported && (
          <button
            type="button"
            onClick={onResetMap}
            className="px-2.5 py-1 rounded-xl border border-zv-line bg-zv-canvas/90 text-[11.5px] font-medium text-zv-secondary hover:text-zv-primary hover:bg-zv-hover shadow-sm backdrop-blur-md transition-colors cursor-pointer"
          >
            {t('starmap.share.reset')}
          </button>
        )}
        <button
          type="button"
          aria-label={t('starmap.share.title')}
          title={t('starmap.share.title')}
          onClick={openModal}
          className="cursor-pointer rounded-xl border border-zv-line bg-zv-canvas/90 p-2 text-zv-muted hover:bg-zv-hover hover:text-zv-primary shadow-sm backdrop-blur-md transition-colors"
        >
          <IconUpload size={14} />
        </button>
      </div>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-xs p-4">
          <div className="w-full max-w-lg rounded-2xl border border-zv-line bg-zv-canvas shadow-2xl overflow-hidden flex flex-col">
            <div className="px-5 py-3.5 border-b border-zv-line flex items-center justify-between">
              <span className="text-sm font-semibold text-zv-primary">{t('starmap.share.title')}</span>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="p-1 rounded-lg text-zv-muted hover:text-zv-primary hover:bg-zv-hover cursor-pointer"
              >
                <IconX size={15} />
              </button>
            </div>
            <div className="p-4 flex flex-col gap-3">
              <p className="text-xs text-zv-secondary leading-relaxed">{t('starmap.share.hint')}</p>
              <textarea
                value={value}
                onChange={(e) => {
                  setValue(e.target.value);
                  setError(null);
                }}
                rows={5}
                className="w-full rounded-xl border border-zv-line bg-zv-surface/50 p-3 text-xs font-mono text-zv-primary outline-none focus:border-zv-primary/50 resize-none break-all"
              />
              {error && <p className="text-xs text-zv-danger">{error}</p>}
            </div>
            <div className="px-5 py-3 border-t border-zv-line bg-zv-surface/35 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => void handleCopy()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-zv-line bg-zv-canvas text-xs font-medium text-zv-primary hover:bg-zv-hover cursor-pointer"
              >
                {copied ? <IconCheck size={13} className="text-zv-success" /> : <IconCopy size={13} />}
                <span>{copied ? t('starmap.inspector.copied') : t('starmap.inspector.copy')}</span>
              </button>
              <button
                type="button"
                onClick={handleLoad}
                className="px-4 py-1.5 rounded-xl bg-zv-primary text-zv-canvas text-xs font-medium hover:opacity-90 cursor-pointer"
              >
                {t('starmap.share.load')}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
