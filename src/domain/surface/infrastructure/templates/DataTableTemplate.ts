import { z } from 'zod';
import type {
  PrismTemplateDescriptor,
  PrismTemplateExpansionResult,
  PrismWidgetSize,
} from '../../application/contracts/IPrismTemplateRepository.js';
import {
  escapeHtml,
  getBasePrismStyles,
  resolveSizeHeight,
  safeJsonScript,
} from './templateUtils.js';
import { CHANNEL_IDS } from '../../../channels/catalog/ChannelIdentifiers.js';

export const dataTableColumnSchema = z.object({
  key: z.string().trim().min(1, "Column key is required"),
  label: z.string().trim().min(1, "Column label is required"),
  width: z.string().optional(),
  align: z.enum(['left', 'center', 'right']).optional().default('left'),
  sortable: z.boolean().optional().default(true),
  format: z
    .enum(['text', 'number', 'badge', 'date', 'currency'])
    .optional()
    .default('text'),
});

export const dataTablePropsSchema = z.object({
  columns: z.array(dataTableColumnSchema).min(1, "At least one column is required"),
  rows: z.array(z.record(z.string(), z.unknown())).default([]),
  pagination: z
    .object({
      pageSize: z.number().optional().default(10),
    })
    .optional()
    .default({ pageSize: 10 }),
  searchable: z.boolean().optional().default(true),
  summary: z.string().optional(),
});

export type DataTableProps = z.infer<typeof dataTablePropsSchema>;

export class DataTableTemplate implements PrismTemplateDescriptor<DataTableProps> {
  public readonly id = 'data-table';
  public readonly name = 'Data Table';
  public readonly description =
    'Displays interactive tabular data with real-time text search, column sorting, pagination, and multi-format cells.';
  public readonly category = 'tabular' as const;
  public readonly schema = dataTablePropsSchema;
  public readonly supportedChannels = [
    'web',
    'desktop',
    'cli',
    CHANNEL_IDS.telegram,
    CHANNEL_IDS.discord,
    'whatsapp',
  ] as const;
  public readonly defaultSize: PrismWidgetSize = 'expanded';
  public readonly promptSignature =
    '{ columns: Array<{ key: string, label: string, format?: "text"|"number"|"badge"|"date"|"currency" }>, rows: Record<string, unknown>[], searchable?: boolean, pagination?: { pageSize?: number }, summary?: string }';

  public expand(input: {
    readonly title: string;
    readonly size?: PrismWidgetSize;
    readonly props: DataTableProps;
  }): PrismTemplateExpansionResult {
    const validated = this.schema.parse(input.props);
    const size = input.size ?? this.defaultSize;
    const initialHeight = resolveSizeHeight(size, 380);

    const searchHtml = validated.searchable
      ? `<div class="prism-table-toolbar">
           <input type="text" id="tableSearch" class="prism-input" placeholder="Search ${validated.rows.length} records..." />
         </div>`
      : '';

    const summaryHtml = validated.summary
      ? `<div class="prism-subtitle">${escapeHtml(validated.summary)}</div>`
      : '';

    const initialPage = validated.rows.slice(0, validated.pagination?.pageSize || 10);
    const initialRowsHtml = initialPage.length === 0
      ? '<tr><td colspan="' + validated.columns.length + '" style="text-align:center;color:var(--prism-text-muted);padding:24px;">No records.</td></tr>'
      : initialPage
          .map((row) => {
            return (
              '<tr>' +
              validated.columns
                .map((col) => {
                  const val = row[col.key] ?? '';
                  let cell = escapeHtml(val);
                  if (col.format === 'badge') {
                    cell = `<span class="prism-badge prism-badge-info">${cell}</span>`;
                  }
                  return `<td style="text-align:${col.align || 'left'}">${cell}</td>`;
                })
                .join('') +
              '</tr>'
            );
          })
          .join('');

    const html = `
      <div class="prism-container prism-table-container">
        <div class="prism-header">
          <div>
            <div class="prism-title">${escapeHtml(input.title || 'Data Table')}</div>
            ${summaryHtml}
          </div>
          <span class="prism-badge prism-badge-neutral" id="rowCountBadge">${validated.rows.length} rows</span>
        </div>
        ${searchHtml}
        <div class="prism-table-scroll">
          <table class="prism-table" id="dataTable">
            <thead>
              <tr id="tableHeadRow"></tr>
            </thead>
            <tbody id="tableBody">${initialRowsHtml}</tbody>
          </table>
        </div>
        <div class="prism-table-pagination" id="tablePagination">
          <span class="prism-page-info" id="pageInfo">Page 1</span>
          <div class="prism-page-controls">
            <button class="prism-btn prism-btn-sm" id="prevPageBtn">&larr; Prev</button>
            <button class="prism-btn prism-btn-sm" id="nextPageBtn">Next &rarr;</button>
          </div>
        </div>
      </div>
    `.trim();

    const css = `
      ${getBasePrismStyles()}

      .prism-table-container {
        padding: 14px;
        gap: 10px;
      }

      .prism-table-toolbar {
        display: flex;
        gap: 8px;
      }

      .prism-input {
        background: var(--prism-bg);
        border: 1px solid var(--prism-border);
        border-radius: 6px;
        padding: 6px 10px;
        font-size: 12px;
        color: var(--prism-text);
        outline: none;
        width: 100%;
        max-width: 280px;
        transition: border-color 0.15s ease;
      }

      .prism-input:focus {
        border-color: var(--prism-border-focus);
      }

      .prism-table-scroll {
        overflow-x: auto;
        border: 1px solid var(--prism-border);
        border-radius: 6px;
      }

      .prism-table {
        width: 100%;
        border-collapse: collapse;
        font-size: 12px;
        text-align: left;
      }

      .prism-table th {
        background: var(--prism-bg);
        color: var(--prism-text-muted);
        font-weight: 600;
        padding: 8px 12px;
        border-bottom: 1px solid var(--prism-border);
        user-select: none;
        cursor: pointer;
        white-space: nowrap;
      }

      .prism-table th:hover {
        color: var(--prism-text);
      }

      .prism-table td {
        padding: 8px 12px;
        border-bottom: 1px solid var(--prism-border);
        color: var(--prism-text);
      }

      .prism-table tr:hover td {
        background: var(--prism-surface-hover);
      }

      .prism-table tr:last-child td {
        border-bottom: none;
      }

      .prism-table-pagination {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding-top: 4px;
      }

      .prism-page-info {
        font-size: 11px;
        color: var(--prism-text-muted);
      }

      .prism-page-controls {
        display: flex;
        gap: 6px;
      }

      .prism-btn {
        background: var(--prism-bg);
        border: 1px solid var(--prism-border);
        color: var(--prism-text);
        border-radius: 6px;
        padding: 4px 10px;
        font-size: 12px;
        cursor: pointer;
        transition: all 0.15s ease;
      }

      .prism-btn:hover:not(:disabled) {
        background: var(--prism-surface-hover);
        border-color: var(--prism-border-focus);
      }

      .prism-btn:disabled {
        opacity: 0.4;
        cursor: not-allowed;
      }

      .prism-sort-indicator {
        margin-left: 4px;
        font-size: 10px;
      }
    `.trim();

    const config = {
      columns: validated.columns,
      rows: validated.rows,
      pageSize: validated.pagination?.pageSize || 10,
    };

    const jsFunctions = `
      function initPrismTable(config) {
        const columns = config.columns;
        let allRows = config.rows.slice();
        let filteredRows = allRows.slice();
        const pageSize = config.pageSize || 10;
        let currentPage = 1;
        let sortKey = null;
        let sortAsc = true;

        const headRow = document.getElementById('tableHeadRow');
        const body = document.getElementById('tableBody');
        const searchInput = document.getElementById('tableSearch');
        const pageInfo = document.getElementById('pageInfo');
        const prevBtn = document.getElementById('prevPageBtn');
        const nextBtn = document.getElementById('nextPageBtn');
        const countBadge = document.getElementById('rowCountBadge');

        function renderHead() {
          if (!headRow) return;
          headRow.innerHTML = columns.map(col => {
            const isSorted = sortKey === col.key;
            const arrow = isSorted ? (sortAsc ? ' ▲' : ' ▼') : '';
            return '<th data-key="' + col.key + '" style="text-align:' + (col.align || 'left') + '">' +
              col.label + '<span class="prism-sort-indicator">' + arrow + '</span></th>';
          }).join('');

          headRow.querySelectorAll('th').forEach(th => {
            th.addEventListener('click', () => {
              const key = th.getAttribute('data-key');
              if (sortKey === key) {
                sortAsc = !sortAsc;
              } else {
                sortKey = key;
                sortAsc = true;
              }
              applySort();
              renderBody();
              renderHead();
            });
          });
        }

        function applySort() {
          if (!sortKey) return;
          filteredRows.sort((a, b) => {
            const vA = a[sortKey] ?? '';
            const vB = b[sortKey] ?? '';
            if (typeof vA === 'number' && typeof vB === 'number') {
              return sortAsc ? vA - vB : vB - vA;
            }
            return sortAsc
              ? String(vA).localeCompare(String(vB))
              : String(vB).localeCompare(String(vA));
          });
        }

        function renderBody() {
          if (!body) return;
          const totalPages = Math.max(1, Math.ceil(filteredRows.length / pageSize));
          if (currentPage > totalPages) currentPage = totalPages;
          if (currentPage < 1) currentPage = 1;

          const start = (currentPage - 1) * pageSize;
          const pageSlice = filteredRows.slice(start, start + pageSize);

          if (pageSlice.length === 0) {
            body.innerHTML = '<tr><td colspan="' + columns.length + '" style="text-align:center;color:#8b949e;padding:24px;">No matching records found.</td></tr>';
          } else {
            body.innerHTML = pageSlice.map(row => {
              return '<tr>' + columns.map(col => {
                const val = row[col.key] ?? '';
                let cellHtml = String(val);
                if (col.format === 'badge') {
                  cellHtml = '<span class="prism-badge prism-badge-info">' + val + '</span>';
                }
                return '<td style="text-align:' + (col.align || 'left') + '">' + cellHtml + '</td>';
              }).join('') + '</tr>';
            }).join('');
          }

          if (pageInfo) {
            pageInfo.textContent = 'Showing ' + (filteredRows.length === 0 ? 0 : start + 1) + ' - ' +
              Math.min(start + pageSize, filteredRows.length) + ' of ' + filteredRows.length;
          }
          if (countBadge) {
            countBadge.textContent = filteredRows.length + ' rows';
          }
          if (prevBtn) prevBtn.disabled = currentPage <= 1;
          if (nextBtn) nextBtn.disabled = currentPage >= totalPages;
        }

        if (searchInput) {
          searchInput.addEventListener('input', (e) => {
            const q = e.target.value.toLowerCase().trim();
            if (!q) {
              filteredRows = allRows.slice();
            } else {
              filteredRows = allRows.filter(row => {
                return Object.values(row).some(v => String(v).toLowerCase().includes(q));
              });
            }
            currentPage = 1;
            applySort();
            renderBody();
          });
        }

        if (prevBtn) {
          prevBtn.addEventListener('click', () => {
            if (currentPage > 1) {
              currentPage--;
              renderBody();
            }
          });
        }

        if (nextBtn) {
          nextBtn.addEventListener('click', () => {
            const totalPages = Math.ceil(filteredRows.length / pageSize);
            if (currentPage < totalPages) {
              currentPage++;
              renderBody();
            }
          });
        }

        renderHead();
        renderBody();
      }
    `.trim();

    const jsExpressions = [
      `initPrismTable(${safeJsonScript(config)});`,
    ];

    return {
      templateId: this.id,
      title: input.title || 'Data Table',
      size,
      html,
      css,
      jsFunctions,
      jsExpressions,
      externalScripts: [],
      initialHeight,
    };
  }

  public degradeToText(props: DataTableProps, title?: string): string {
    const validated = this.schema.parse(props);
    const headerTitle = `[TABLE] ${title || 'Data Table'} (${validated.rows.length} rows)`;
    const headers = '| ' + validated.columns.map((c) => c.label).join(' | ') + ' |';
    const separator = '| ' + validated.columns.map(() => '---').join(' | ') + ' |';
    const rows = validated.rows.slice(0, 25).map((row) => {
      return '| ' + validated.columns.map((c) => String(row[c.key] ?? '')).join(' | ') + ' |';
    });
    const extra = validated.rows.length > 25 ? `\n... and ${validated.rows.length - 25} more rows.` : '';
    return `${headerTitle}\n${headers}\n${separator}\n${rows.join('\n')}${extra}`;
  }
}
