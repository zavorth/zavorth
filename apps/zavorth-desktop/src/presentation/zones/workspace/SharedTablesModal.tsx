import React, { useMemo, useState } from 'react';
import { IconCheck, IconCopy, IconTable, IconX } from '@tabler/icons-react';
import { useTranslator } from '@zavorth/ui';
import {
  extractMarkdownTablesFromMessages,
  tableToCsv,
  type ExtractedSessionTable,
} from '../../../core/workspace/markdownTableExtractor';

export { extractMarkdownTablesFromMessages, tableToCsv, type ExtractedSessionTable };

export interface SharedTablesModalProps {
  readonly isOpen: boolean;
  readonly onClose: () => void;
  readonly messages: readonly { readonly id: string; readonly content: string }[];
}

export const SharedTablesModal: React.FC<SharedTablesModalProps> = ({
  isOpen,
  onClose,
  messages,
}) => {
  const t = useTranslator();
  const tables = useMemo(() => extractMarkdownTablesFromMessages(messages), [messages]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  if (!isOpen) return null;

  const activeTable = tables.find((tbl) => tbl.id === selectedId) ?? tables[0] ?? null;

  const handleCopyCsv = (tbl: ExtractedSessionTable) => {
    void navigator.clipboard?.writeText(tableToCsv(tbl));
    setCopiedId(tbl.id);
    window.setTimeout(() => setCopiedId(null), 1500);
  };

  return (
    <div
      data-testid="shared-tables-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl max-h-[80vh] rounded-2xl border border-zv-line bg-zv-surface shadow-zv-xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-zv-line">
          <div className="flex items-center gap-2">
            <IconTable size={16} className="text-zv-accent" />
            <h2 className="text-sm font-semibold text-zv-primary">
              {t('workspace.tables.title')} ({tables.length})
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('action.close')}
            className="p-1 rounded-lg text-zv-muted hover:text-zv-primary hover:bg-zv-hover cursor-pointer"
          >
            <IconX size={15} />
          </button>
        </div>

        {tables.length === 0 ? (
          <div className="p-10 text-center text-xs text-zv-muted">
            {t('workspace.tables.empty')}
          </div>
        ) : (
          <div className="flex-1 min-h-0 flex flex-col">
            <div className="flex items-center gap-1.5 px-4 py-2 border-b border-zv-line-subtle overflow-x-auto">
              {tables.map((tbl, idx) => (
                <button
                  key={tbl.id}
                  type="button"
                  onClick={() => setSelectedId(tbl.id)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-medium shrink-0 cursor-pointer transition-colors ${
                    activeTable?.id === tbl.id
                      ? 'bg-zv-accent-soft text-zv-accent'
                      : 'text-zv-muted hover:bg-zv-hover hover:text-zv-primary'
                  }`}
                >
                  #{idx + 1} · {tbl.headers[0] || 'Table'} ({tbl.rows.length})
                </button>
              ))}
              {activeTable && (
                <button
                  type="button"
                  onClick={() => handleCopyCsv(activeTable)}
                  className="ml-auto inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-zv-line bg-zv-raised text-[11px] font-medium text-zv-primary hover:bg-zv-hover cursor-pointer"
                >
                  {copiedId === activeTable.id ? <IconCheck size={12} /> : <IconCopy size={12} />}
                  <span>{t('chat.embed.tableCopyCsv')}</span>
                </button>
              )}
            </div>

            {activeTable && (
              <div className="flex-1 overflow-auto p-4">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-zv-line text-zv-muted">
                      {activeTable.headers.map((h, i) => (
                        <th key={i} className="px-3 py-2 font-semibold">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zv-line-subtle text-zv-primary">
                    {activeTable.rows.map((row, rIdx) => (
                      <tr key={rIdx} className="hover:bg-zv-hover/40">
                        {row.map((cell, cIdx) => (
                          <td key={cIdx} className="px-3 py-2">
                            {cell}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
