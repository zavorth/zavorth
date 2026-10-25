"use client";

/**
 * DataTable — Shared UI primitive (T-29)
 *
 * Configurable data table with sticky header, row click,
 * and optional loading/empty states. Extracts the shared
 * table rendering pattern from RequestLogger and ProxyLogger.
 *
 * IconActivity:
 *   <DataTable
 *     columns={visibleColumns}
 *     data={filteredLogs}
 *     renderCell={(row, column) => <span>{row[column.key]}</span>}
 *     onRowClick={(row) => openDetail(row)}
 *     selectedId={selectedLog?.id}
 *     loading={isLoading}
 *     emptyIcon={IconFileText}
 *     emptyMessage="No logs found"
 *   />
 */

import {
  IconLoader2,
  IconFileText as FileTextIcon,
} from "@tabler/icons-react";

interface DataTableColumn {
  key: string;
  label: string;
  maxWidth?: string;
}

interface DataTableRow {
  id?: string | number;
  [key: string]: unknown;
}

interface DataTableProps {
  columns?: DataTableColumn[];
  data?: DataTableRow[];
  renderCell: (row: DataTableRow, column: DataTableColumn) => React.ReactNode;
  renderHeader?: (column: DataTableColumn) => React.ReactNode;
  onRowClick?: (row: DataTableRow) => void;
  selectedId?: string | number;
  loading?: boolean;
  maxHeight?: string;
  emptyIcon?: React.ComponentType<{ className?: string }>;
  emptyMessage?: string;
}

export default function DataTable({
  columns = [],
  data = [],
  renderCell,
  renderHeader,
  onRowClick,
  selectedId,
  loading = false,
  maxHeight = "calc(100vh - 320px)",
  emptyIcon = FileTextIcon,
  emptyMessage = "No data found",
}: DataTableProps) {
  if (loading) {
    return (
      <div className="flex items-center justify-center p-12 text-secondary font-small">
        <IconLoader2 className="animate-spin mr-2" size="20" strokeWidth="2" />
        Loading...
      </div>
    );
  }

  if (data.length === 0) {
    const EmptyIcon = emptyIcon;
    return (
      <div className="flex flex-col items-center justify-center p-12 text-secondary font-small">
        <EmptyIcon className="w-8 h-8 mb-2 opacity-60" />
        {emptyMessage}
      </div>
    );
  }

  return (
    <div className="overflow-auto rounded-md border border-surface-border bg-surface-elevated">
      <table className="w-full text-sm border-collapse">
        <thead>
          <tr>
            {columns.map((col) => (
              <th
                key={col.key}
                className="px-4 py-2 text-left font-semibold text-secondary border-b border-surface-border sticky top-0 z-1 bg-surface-header z-10 whitespace-nowrap uppercase text-[11px] tracking-[0.5px]"
              >
                {renderHeader ? renderHeader(col) : col.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.map((row, idx) => {
            const isSelected = row.id === selectedId;
            const isEven = idx % 2 === 0;
            return (
              <tr
                key={row.id || idx}
                onClick={() => onRowClick?.(row)}
                className={`cursor-pointer transition-colors duration-150 ${
                  isSelected
                    ? "bg-surface-selected"
                    : isEven
                      ? "bg-transparent"
                      : "bg-surface-row-alt"
                }`}
                onMouseEnter={(e) => {
                  if (!isSelected) {
                    e.currentTarget.classList.add("bg-surface-row-hover");
                  }
                }}
                onMouseLeave={(e) => {
                  if (!isSelected) {
                    e.currentTarget.classList.remove("bg-surface-row-hover");
                  }
                }}
              >
                {columns.map((col) => (
                  <td
                    key={col.key}
                    className="px-4 py-2 whitespace-nowrap overflow-hidden text-ellipsis border-b border-surface-row"
                    style={{ maxWidth: col.maxWidth || "200px" }}
                  >
                    {renderCell(row, col)}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
