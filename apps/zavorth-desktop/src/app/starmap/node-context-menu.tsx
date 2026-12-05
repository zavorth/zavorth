import { useState } from 'react';
import { useTranslator } from '@zavorth/ui';
import { IconEdit, IconTrash, IconX } from '@tabler/icons-react';
import {
  deleteLearningNode,
  editLearningNode,
  evictStarmapNode,
  getLearningNode,
  loadStarmapGraph,
} from '@/core/starmap/StarmapBus';

export interface NodeMenuTarget {
  readonly id: string;
  readonly kind: 'memory' | 'skill';
  readonly label: string;
  readonly x: number;
  readonly y: number;
}

interface NodeContextMenuProps {
  readonly onClose: () => void;
  readonly onNodeRemoved: () => void;
  readonly target: NodeMenuTarget | null;
}

interface EditState {
  readonly content: string;
  readonly id: string;
  readonly label: string;
}

export function NodeContextMenu({ onClose, onNodeRemoved, target }: NodeContextMenuProps) {
  const t = useTranslator();
  const [editing, setEditing] = useState<EditState | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const openEdit = async () => {
    if (!target) return;
    setLoading(true);
    setError(null);
    try {
      const detail = await getLearningNode(target.id);
      setEditing({ content: detail.content || target.label, id: target.id, label: target.label });
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async () => {
    if (!editing) return;
    setSaving(true);
    setError(null);
    try {
      const res = await editLearningNode(editing.id, editing.content);
      if (!res.ok) {
        throw new Error(res.message || 'Failed to save node');
      }
      setEditing(null);
      void loadStarmapGraph(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!target) return;
    const { id } = target;
    const rollback = evictStarmapNode(id);
    onNodeRemoved();
    try {
      const res = await deleteLearningNode(id);
      if (!res.ok) {
        rollback();
      }
    } catch {
      rollback();
    }
  };

  return (
    <>
      {target && !editing && (
        <div
          className="fixed inset-0 z-40"
          onClick={onClose}
          onContextMenu={(e) => {
            e.preventDefault();
            onClose();
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              left: `${Math.min(target.x, (typeof window !== 'undefined' ? window.innerWidth : 1200) - 210)}px`,
              top: `${Math.min(target.y, (typeof window !== 'undefined' ? window.innerHeight : 800) - 120)}px`,
            }}
            className="fixed z-50 w-48 rounded-xl border border-zv-line bg-zv-canvas/95 shadow-xl backdrop-blur-xl p-1.5 flex flex-col gap-0.5"
          >
            <div className="px-2.5 py-1 text-[11px] font-medium text-zv-muted truncate border-b border-zv-line/60 mb-0.5">
              {target.label}
            </div>
            <button
              type="button"
              disabled={loading}
              onClick={() => void openEdit()}
              className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer disabled:opacity-50 text-left"
            >
              <IconEdit size={13} className="text-zv-muted" />
              <span>{t('starmap.menu.edit')}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleDelete()}
              className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs text-zv-danger hover:bg-zv-danger-soft/50 transition-colors cursor-pointer text-left"
            >
              <IconTrash size={13} />
              <span>{t('starmap.menu.remove')}</span>
            </button>
          </div>
        </div>
      )}

      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-xs p-4">
          <div className="w-full max-w-xl rounded-2xl border border-zv-line bg-zv-canvas shadow-2xl overflow-hidden flex flex-col">
            <div className="px-5 py-3.5 border-b border-zv-line flex items-center justify-between gap-3">
              <span className="text-sm font-semibold text-zv-primary truncate">
                {editing.label}
              </span>
              <button
                type="button"
                onClick={() => !saving && setEditing(null)}
                className="p-1 rounded-lg text-zv-muted hover:text-zv-primary hover:bg-zv-hover cursor-pointer"
              >
                <IconX size={15} />
              </button>
            </div>
            <div className="p-4 flex flex-col gap-3">
              <textarea
                value={editing.content}
                onChange={(e) =>
                  setEditing((prev) => (prev ? { ...prev, content: e.target.value } : prev))
                }
                rows={10}
                className="w-full rounded-xl border border-zv-line bg-zv-surface/50 p-3 text-xs text-zv-primary font-mono leading-relaxed outline-none focus:border-zv-primary/50 resize-none"
              />
              {error && <p className="text-xs text-zv-danger">{error}</p>}
            </div>
            <div className="px-5 py-3 border-t border-zv-line bg-zv-surface/35 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => setEditing(null)}
                className="px-3.5 py-1.5 rounded-xl border border-zv-line bg-zv-canvas text-xs font-medium text-zv-secondary hover:text-zv-primary hover:bg-zv-hover cursor-pointer"
              >
                {t('action.cancel')}
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSave()}
                className="px-4 py-1.5 rounded-xl bg-zv-primary text-zv-canvas text-xs font-medium hover:opacity-90 cursor-pointer disabled:opacity-50"
              >
                {saving ? t('common.loading') : t('action.save')}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
