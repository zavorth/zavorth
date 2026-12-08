import React, { useMemo, useState } from 'react';
import {
  createMarginaliaEngine,
  type MarginaliaAnnotation,
  type MarginaliaTargetKind,
} from '@zavorth/core';
import { Icon, useTranslator } from '@zavorth/ui';

const MARGINALIA_STORAGE_KEY = 'zavorth.presentation.marginalia';

function loadSavedAnnotations(): readonly MarginaliaAnnotation[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(MARGINALIA_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as MarginaliaAnnotation[]) : [];
  } catch {
    return [];
  }
}

function saveAnnotations(items: readonly MarginaliaAnnotation[]): void {
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(MARGINALIA_STORAGE_KEY, JSON.stringify(items));
  }
}

export const MarginaliaPane: React.FC = () => {
  const t = useTranslator();
  const engine = useMemo(() => createMarginaliaEngine(loadSavedAnnotations()), []);
  const [items, setItems] = useState<readonly MarginaliaAnnotation[]>(() => engine.list());
  const [targetKind, setTargetKind] = useState<MarginaliaTargetKind>('file');
  const [targetId, setTargetId] = useState('');
  const [body, setBody] = useState('');

  const sync = (): void => {
    const next = engine.list();
    saveAnnotations(next);
    setItems(next);
  };

  const handleAdd = (e: React.FormEvent): void => {
    e.preventDefault();
    if (!targetId.trim() || !body.trim()) return;
    engine.add({
      targetKind,
      targetId: targetId.trim(),
      author: 'operator',
      body: body.trim(),
    });
    setBody('');
    sync();
  };

  const summary = engine.summary();

  return (
    <div
      data-testid="marginalia-pane"
      className="flex-1 flex flex-col min-h-0 bg-zv-canvas overflow-hidden text-xs"
    >
      <div className="h-8 px-3 border-b border-zv-line flex items-center justify-between shrink-0">
        <span className="font-medium text-zv-primary">{t('workspace.marginalia.title')}</span>
        <span className="font-mono text-[11px] text-zv-muted">
          {t('workspace.marginalia.summaryCount', { open: summary.open, resolved: summary.resolved })}
        </span>
      </div>

      <form onSubmit={handleAdd} className="p-2.5 border-b border-zv-line flex flex-col gap-1.5">
        <div className="flex items-center gap-1.5">
          <select
            value={targetKind}
            onChange={(e) => setTargetKind(e.target.value as MarginaliaTargetKind)}
            className="px-1.5 py-1 rounded bg-zv-raised border border-zv-line text-zv-primary text-[11px]"
          >
            <option value="file">{t('watches.tagFile')}</option>
            <option value="diff">{t('workspace.marginalia.diffKind')}</option>
            <option value="turn">{t('workspace.marginalia.turnKind')}</option>
          </select>
          <input
            type="text"
            data-testid="marginalia-target-input"
            value={targetId}
            onChange={(e) => setTargetId(e.target.value)}
            placeholder={t('workspace.marginalia.targetPlaceholder')}
            className="flex-1 px-2 py-1 rounded bg-zv-raised border border-zv-line text-zv-primary text-[11px]"
          />
        </div>
        <div className="flex items-center gap-1.5">
          <input
            type="text"
            data-testid="marginalia-body-input"
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder={t('workspace.marginalia.notePlaceholder')}
            className="flex-1 px-2 py-1 rounded bg-zv-raised border border-zv-line text-zv-primary text-[11px]"
          />
          <button
            type="submit"
            data-testid="marginalia-add-btn"
            className="px-2.5 py-1 rounded bg-[var(--zv-alias-accent-solid)] text-white text-[11px] font-medium"
          >
            {t('action.add')}
          </button>
        </div>
      </form>

      <div className="flex-1 overflow-y-auto p-2.5 flex flex-col gap-2">
        {items.map((item) => (
          <div
            key={item.id}
            data-testid={`marginalia-item-${item.id}`}
            className={`p-2 rounded border border-zv-line bg-zv-raised flex flex-col gap-1 ${
              item.resolved ? 'opacity-60' : ''
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[10.5px] text-zv-muted truncate">
                {`${item.targetKind}:${item.targetId}`}
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    if (item.resolved) {
                      engine.reopen(item.id);
                    } else {
                      engine.resolve(item.id);
                    }
                    sync();
                  }}
                  className="p-0.5 text-zv-muted hover:text-zv-primary"
                >
                  <Icon name="chrome.check" size={12} />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    engine.remove(item.id);
                    sync();
                  }}
                  className="p-0.5 text-zv-muted hover:text-zv-danger"
                >
                  <Icon name="chrome.x" size={12} />
                </button>
              </div>
            </div>
            <p className="text-zv-primary text-[11.5px]">{item.body}</p>
          </div>
        ))}
      </div>
    </div>
  );
};
