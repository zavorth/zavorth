import React, { useEffect, useMemo, useState } from 'react';
import { useTranslator } from '@zavorth/ui';
import { fetchGatewayHttpJson } from '@/core/gateway/gatewayHttpClient';
import {
  IconDownload,
  IconPlus,
  IconSearch,
  IconTable,
  IconTrash,
} from '@tabler/icons-react';
import { rendererLogger } from '../../../core/logging/rendererLogger.js';

export interface SharedTableColumn {
  readonly id: string;
  readonly label: string;
}

export interface SharedTableRow {
  readonly id: string;
  readonly cells: Readonly<Record<string, string>>;
}

export interface SharedTableRecord {
  readonly id: string;
  readonly name: string;
  readonly columns: readonly SharedTableColumn[];
  readonly rows: readonly SharedTableRow[];
  readonly updatedAt: number;
}

export interface RoomSharedTablesViewProps {
  readonly channelId: string;
  readonly channelName: string;
}

const STORAGE_PREFIX = 'zavorth.room.tables.v1.';

function loadTables(channelId: string): readonly SharedTableRecord[] {
  try {
    const raw = localStorage.getItem(`${STORAGE_PREFIX}${channelId}`);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SharedTableRecord[]) : [];
  } catch {
    return [];
  }
}

function saveTables(channelId: string, tables: readonly SharedTableRecord[]): void {
  try {
    localStorage.setItem(`${STORAGE_PREFIX}${channelId}`, JSON.stringify(tables));
  } catch (error) { rendererLogger.debug('Storage quota unavailable in restricted contexts', error); }
}

function createId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function exportTableToCsv(table: SharedTableRecord): string {
  const escape = (val: string) => `"${val.replace(/"/g, '""')}"`;
  const header = table.columns.map((c) => escape(c.label)).join(',');
  const lines = table.rows.map((r) =>
    table.columns.map((c) => escape(r.cells[c.id] ?? '')).join(','),
  );
  return [header, ...lines].join('\n');
}

function downloadText(filename: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export const RoomSharedTablesView: React.FC<RoomSharedTablesViewProps> = ({
  channelId,
  channelName,
}) => {
  const t = useTranslator();

  const [tables, setTables] = useState<readonly SharedTableRecord[]>(() => loadTables(channelId));
  const [activeTableId, setActiveTableId] = useState<string | null>(() => loadTables(channelId)[0]?.id ?? null);
  const [searchQuery, setSearchQuery] = useState('');
  const [newTableName, setNewTableName] = useState('');
  const [isCreatingTable, setIsCreatingTable] = useState(false);
  const [newColName, setNewColName] = useState('');

  useEffect(() => {
    const loaded = loadTables(channelId);
    setTables(loaded);
    setActiveTableId(loaded[0]?.id ?? null);
    let cancelled = false;
    void fetchGatewayHttpJson<{ readonly tables?: readonly SharedTableRecord[] }>(
      `/api/rooms/${encodeURIComponent(channelId)}/tables`,
    ).then((res) => {
      if (cancelled || !res.ok || !Array.isArray(res.data?.tables)) return;
      if (res.data.tables.length > 0) {
        setTables(res.data.tables);
        saveTables(channelId, res.data.tables);
        setActiveTableId((curr) => curr ?? res.data?.tables?.[0]?.id ?? null);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [channelId]);

  const commitTables = (next: readonly SharedTableRecord[]) => {
    setTables(next);
    saveTables(channelId, next);
    void fetchGatewayHttpJson(`/api/rooms/${encodeURIComponent(channelId)}/tables`, {
      method: 'PUT',
      body: JSON.stringify({ tables: next }),
    });
  };

  const activeTable = useMemo(
    () => tables.find((t) => t.id === activeTableId) ?? tables[0] ?? null,
    [tables, activeTableId],
  );

  const filteredRows = useMemo(() => {
    if (!activeTable) return [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return activeTable.rows;
    return activeTable.rows.filter((row) =>
      Object.values(row.cells).some((val) => val.toLowerCase().includes(q)),
    );
  }, [activeTable, searchQuery]);

  const handleCreateTable = (preset?: 'tasks' | 'decisions') => {
    const cols: SharedTableColumn[] =
      preset === 'decisions'
        ? [
            { id: 'c1', label: t('rooms.tables.colDecision') },
            { id: 'c2', label: t('rooms.tables.colOwner') },
            { id: 'c3', label: t('rooms.tables.colStatus') },
          ]
        : [
            { id: 'c1', label: t('rooms.tables.colItem') },
            { id: 'c2', label: t('rooms.tables.colAssignee') },
            { id: 'c3', label: t('rooms.tables.colStatus') },
            { id: 'c4', label: t('rooms.tables.colNotes') },
          ];

    const name =
      newTableName.trim() ||
      (preset === 'decisions'
        ? t('rooms.tables.adrTemplate')
        : `${t('rooms.tables.tab')} ${tables.length + 1}`);

    const created: SharedTableRecord = {
      id: createId('tbl'),
      name,
      columns: cols,
      rows: [{ id: createId('row'), cells: {} }],
      updatedAt: Date.now(),
    };
    const next = [created, ...tables];
    commitTables(next);
    setActiveTableId(created.id);
    setNewTableName('');
    setIsCreatingTable(false);
  };

  const updateActiveTable = (updater: (tbl: SharedTableRecord) => SharedTableRecord) => {
    if (!activeTable) return;
    commitTables(
      tables.map((t) => (t.id === activeTable.id ? { ...updater(t), updatedAt: Date.now() } : t)),
    );
  };

  const handleCellChange = (rowId: string, colId: string, value: string) => {
    updateActiveTable((tbl) => ({
      ...tbl,
      rows: tbl.rows.map((r) =>
        r.id === rowId ? { ...r, cells: { ...r.cells, [colId]: value } } : r,
      ),
    }));
  };

  const handleAddRow = () => {
    updateActiveTable((tbl) => ({
      ...tbl,
      rows: [...tbl.rows, { id: createId('row'), cells: {} }],
    }));
  };

  const handleDeleteRow = (rowId: string) => {
    updateActiveTable((tbl) => ({
      ...tbl,
      rows: tbl.rows.filter((r) => r.id !== rowId),
    }));
  };

  const handleAddColumn = (e: React.FormEvent) => {
    e.preventDefault();
    const label = newColName.trim();
    if (!label) return;
    updateActiveTable((tbl) => ({
      ...tbl,
      columns: [...tbl.columns, { id: createId('col'), label }],
    }));
    setNewColName('');
  };

  const handleDeleteTable = (tableId: string) => {
    const next = tables.filter((t) => t.id !== tableId);
    commitTables(next);
    if (activeTableId === tableId) {
      setActiveTableId(next[0]?.id ?? null);
    }
  };

  return (
    <div data-testid="channel-tables-view" className="flex flex-col gap-4 py-3 zv-animate-fade">
      {/* Header bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="m-0 text-[14px] font-semibold text-zv-primary">
            {t('rooms.tables.title')} · #{channelName}
          </h2>
          <p className="m-0 mt-0.5 text-[12px] text-zv-muted">
            {t('rooms.tables.subtitle')}
          </p>
        </div>

        <button
          type="button"
          data-testid="room-table-create-btn"
          onClick={() => setIsCreatingTable((prev) => !prev)}
          className="inline-flex items-center gap-1.5 rounded-full bg-zv-primary px-3.5 py-1.5 text-[11.5px] font-medium text-zv-canvas hover:opacity-90 transition-opacity cursor-pointer"
        >
          <IconPlus size={13} />
          <span>{t('rooms.tables.newTable')}</span>
        </button>
      </div>

      {isCreatingTable && (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-zv-line/75 bg-zv-surface/65 p-3 zv-animate-fade">
          <input
            type="text"
            data-testid="room-table-name-input"
            value={newTableName}
            onChange={(e) => setNewTableName(e.target.value)}
            placeholder={t('rooms.tables.namePlaceholder')}
            className="h-8 flex-1 min-w-[200px] rounded-lg border border-zv-line/70 bg-zv-canvas px-2.5 text-xs text-zv-primary outline-none focus:border-zv-primary"
          />
          <button
            type="button"
            data-testid="room-table-confirm-btn"
            onClick={() => handleCreateTable('tasks')}
            className="rounded-full bg-zv-primary px-3.5 py-1.5 text-[11.5px] font-medium text-zv-canvas hover:opacity-90 cursor-pointer"
          >
            {t('rooms.tables.create')}
          </button>
          <button
            type="button"
            onClick={() => handleCreateTable('decisions')}
            className="rounded-full border border-zv-line bg-zv-canvas px-3 py-1.5 text-[11.5px] font-medium text-zv-secondary hover:text-zv-primary cursor-pointer"
          >
            {t('rooms.tables.adrTemplate')}
          </button>
        </div>
      )}

      {tables.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-3xl border border-zv-line/60 bg-zv-surface/35 px-6 py-12 text-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-zv-surface text-zv-muted">
            <IconTable size={18} />
          </div>
          <span className="text-sm font-medium text-zv-primary">
            {t('rooms.tables.emptyTitle')}
          </span>
          <span className="max-w-md text-xs leading-relaxed text-zv-secondary">
            {t('rooms.tables.emptyBody')}
          </span>
          <button
            type="button"
            onClick={() => handleCreateTable('tasks')}
            className="mt-1 inline-flex items-center gap-1.5 rounded-full bg-zv-primary px-4 py-1.5 text-xs font-medium text-zv-canvas hover:opacity-90 cursor-pointer"
          >
            <IconPlus size={13} />
            <span>{t('rooms.tables.createFirst')}</span>
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {/* Table selector pills */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {tables.map((tbl) => (
                <button
                  key={tbl.id}
                  type="button"
                  onClick={() => setActiveTableId(tbl.id)}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11.5px] font-medium transition-colors cursor-pointer ${
                    activeTable?.id === tbl.id
                      ? 'bg-zv-primary text-zv-canvas'
                      : 'border border-zv-line/70 bg-zv-surface/60 text-zv-secondary hover:text-zv-primary'
                  }`}
                >
                  <IconTable size={12} />
                  <span>{tbl.name}</span>
                  <span className="opacity-70 text-[10px]">({tbl.rows.length})</span>
                </button>
              ))}
            </div>

            {activeTable && (
              <div className="flex items-center gap-1.5">
                <div className="relative">
                  <IconSearch size={12} className="absolute left-2.5 top-2 text-zv-muted pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={t('rooms.tables.filterRows')}
                    className="h-7 w-40 rounded-lg border border-zv-line/70 bg-zv-surface/70 pl-7 pr-2 text-[11px] text-zv-primary outline-none"
                  />
                </div>
                <button
                  type="button"
                  onClick={() =>
                    downloadText(
                      `${activeTable.name.toLowerCase().replace(/\s+/g, '-')}.csv`,
                      exportTableToCsv(activeTable),
                      'text/csv;charset=utf-8',
                    )
                  }
                  className="inline-flex h-7 items-center gap-1 rounded-lg border border-zv-line/70 bg-zv-canvas px-2.5 text-[11px] text-zv-secondary hover:text-zv-primary cursor-pointer"
                >
                  <IconDownload size={12} />
                  <span>{t('chat.embed.tableCopyCsv')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteTable(activeTable.id)}
                  className="p-1.5 rounded-lg text-zv-muted hover:text-zv-danger hover:bg-zv-danger-soft/40 transition-colors cursor-pointer"
                  title={t('rooms.tables.deleteTable')}
                >
                  <IconTrash size={13} />
                </button>
              </div>
            )}
          </div>

          {activeTable && (
            <div className="rounded-2xl border border-zv-line/70 bg-zv-surface/40 overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-zv-line/60 bg-zv-surface/75">
                    {activeTable.columns.map((col) => (
                      <th
                        key={col.id}
                        className="px-3 py-2 text-[11px] font-semibold text-zv-secondary"
                      >
                        {col.label}
                      </th>
                    ))}
                    <th className="w-9 px-2 py-2" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-zv-line/40">
                  {filteredRows.map((row) => (
                    <tr key={row.id} className="group hover:bg-zv-hover/40">
                      {activeTable.columns.map((col) => (
                        <td key={col.id} className="px-2 py-1.5">
                          <input
                            type="text"
                            value={row.cells[col.id] ?? ''}
                            onChange={(e) => handleCellChange(row.id, col.id, e.target.value)}
                            placeholder="—"
                            className="w-full rounded-md bg-transparent px-1.5 py-1 text-xs text-zv-primary placeholder-zv-muted/50 outline-none focus:bg-zv-canvas focus:ring-1 focus:ring-zv-line"
                          />
                        </td>
                      ))}
                      <td className="px-2 py-1.5 text-right">
                        <button
                          type="button"
                          onClick={() => handleDeleteRow(row.id)}
                          className="opacity-0 group-hover:opacity-100 p-1 text-zv-muted hover:text-zv-danger transition-opacity cursor-pointer"
                          title={t('rooms.tables.removeRow')}
                        >
                          <IconTrash size={12} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zv-line/50 bg-zv-surface/60 px-3 py-2">
                <button
                  type="button"
                  data-testid="room-table-add-row"
                  onClick={handleAddRow}
                  className="inline-flex items-center gap-1 rounded-full border border-zv-line/70 bg-zv-canvas px-3 py-1 text-[11px] font-medium text-zv-primary hover:bg-zv-hover cursor-pointer"
                >
                  <IconPlus size={11} />
                  <span>{t('rooms.tables.addRow')}</span>
                </button>

                <form onSubmit={handleAddColumn} className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={newColName}
                    onChange={(e) => setNewColName(e.target.value)}
                    placeholder={t('rooms.tables.newColumn')}
                    className="h-7 w-36 rounded-lg border border-zv-line/70 bg-zv-canvas px-2 text-[11px] text-zv-primary outline-none"
                  />
                  <button
                    type="submit"
                    disabled={!newColName.trim()}
                    className="h-7 rounded-lg border border-zv-line/70 bg-zv-canvas px-2.5 text-[11px] font-medium text-zv-secondary hover:text-zv-primary disabled:opacity-40 cursor-pointer"
                  >
                    +{t('rooms.tables.addColumn')}
                  </button>
                </form>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
