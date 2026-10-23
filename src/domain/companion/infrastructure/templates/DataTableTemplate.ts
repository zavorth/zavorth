import { z } from 'zod';
import type {
  PrismTemplateDescriptor,
  PrismTemplateExpansionResult,
  PrismWidgetSize,
} from '../../contracts/IPrismTemplateRepository.js';
import { escapeHtml, getBasePrismStyles, resolveSizeHeight } from '../templates/templateUtils.js';

const dataTableSchema = z.object({
  columns: z.array(z.object({
    key: z.string().min(1),
    label: z.string().min(1),
  })).min(1),
  rows: z.array(z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()]))).min(1),
  searchable: z.boolean().optional().default(false),
  pageSize: z.number().int().positive().optional().default(10),
});

type DataTableProps = z.infer<typeof dataTableSchema>;

function renderHtml(title: string, props: DataTableProps, size: PrismWidgetSize): string {
  const headers = props.columns.map((c) => `<th data-key="${escapeHtml(c.key)}" class="sortable">${escapeHtml(c.label)}</th>`).join('');
  const bodyRows = props.rows.map((row, ri) => {
    const cells = props.columns.map((c) => `<td data-key="${escapeHtml(c.key)}">${escapeHtml(String(row[c.key] ?? ''))}</td>`).join('');
    return `<tr data-row="${ri}">${cells}</tr>`;
  }).join('');

  return `
  <style>
    ${getBasePrismStyles()}
    .dt-toolbar { display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; }
    .dt-search { background: var(--bg-raised); border: 1px solid var(--border-subtle); border-radius: 6px; color: var(--text-primary); padding: 4px 10px; font-size: 12px; width: 180px; outline: none; }
    .dt-search:focus { border-color: var(--accent-color); }
    .dt-table { width: 100%; border-collapse: collapse; font-size: 12px; }
    .dt-table th { background: var(--bg-raised); color: var(--text-secondary); text-align: left; padding: 6px 10px; font-weight: 600; border-bottom: 1px solid var(--border-subtle); cursor: pointer; user-select: none; white-space: nowrap; }
    .dt-table th:hover { color: var(--text-primary); }
    .dt-table td { padding: 6px 10px; border-bottom: 1px solid var(--border-subtle); color: var(--text-primary); }
    .dt-table tr:hover td { background: var(--bg-raised); }
    .dt-table .sort-asc::after { content: ' ↑'; }
    .dt-table .sort-desc::after { content: ' ↓'; }
    .dt-footer { display: flex; justify-content: space-between; align-items: center; margin-top: 8px; font-size: 11px; color: var(--text-muted); }
    .dt-page-btn { background: var(--bg-raised); border: 1px solid var(--border-subtle); border-radius: 4px; color: var(--text-primary); cursor: pointer; padding: 2px 8px; font-size: 11px; margin: 0 2px; }
    .dt-page-btn:disabled { opacity: 0.4; cursor: default; }
  </style>
  <div class="prism-container">
    <div class="prism-header">${escapeHtml(title)}</div>
    ${props.searchable ? `<div class="dt-toolbar"><input type="text" class="dt-search" placeholder="Search…" /></div>` : ''}
    <table class="dt-table"><thead><tr>${headers}</tr></thead><tbody>${bodyRows}</tbody></table>
    <div class="dt-footer"><span id="dt-count"></span><div id="dt-pager"></div></div>
  </div>
  <script>
  (function() {
    var pageSize = ${props.pageSize ?? 10};
    var tbody = document.querySelector('.dt-table tbody');
    var rows = Array.from(tbody ? tbody.rows : []);
    var visibleRows = rows;
    var currentPage = 0;
    var totalPages = Math.ceil(rows.length / pageSize);
    function showPage(p) {
      currentPage = p;
      rows.forEach(function(r, i) { r.style.display = (i >= p * pageSize && i < (p+1) * pageSize) ? '' : 'none'; });
      var count = document.getElementById('dt-count');
      if (count) count.textContent = rows.length + ' rows · page ' + (p+1) + '/' + Math.max(totalPages,1);
      var pager = document.getElementById('dt-pager');
      if (pager) {
        pager.innerHTML = '';
        if (totalPages > 1) {
          var prev = document.createElement('button'); prev.className = 'dt-page-btn'; prev.textContent = '‹'; prev.disabled = p === 0;
          prev.onclick = function() { showPage(p - 1); }; pager.appendChild(prev);
          var next = document.createElement('button'); next.className = 'dt-page-btn'; next.textContent = '›'; next.disabled = p >= totalPages - 1;
          next.onclick = function() { showPage(p + 1); }; pager.appendChild(next);
        }
      }
    }
    showPage(0);
  })();
  </script>`;
}

function degrade(props: DataTableProps, title?: string): string {
  const header = title ? `[${title}]` : '';
  const colLabels = props.columns.map((c) => c.label).join(' | ');
  const rows = props.rows.slice(0, 20).map((row) => {
    const cells = props.columns.map((c) => String(row[c.key] ?? '')).join(' | ');
    return `  ${cells}`;
  });
  const more = props.rows.length > 20 ? `\n  … (${props.rows.length - 20} more)` : '';
  return `${header}\n${colLabels}\n${rows.join('\n')}${more}`;
}

export const DataTableTemplate: PrismTemplateDescriptor<DataTableProps> = {
  id: 'data-table',
  name: 'Data Table',
  description: 'Interactive data table with column headers, optional search and pagination. Pre-renders first page in HTML.',
  category: 'tabular',
  schema: dataTableSchema as z.ZodType<DataTableProps>,
  supportedChannels: ['web', 'desktop', 'cli', 'telegram', 'discord', 'whatsapp'],
  defaultSize: 'expanded',
  promptSignature: 'data-table: { columns: [{ key, label }], rows: [{ key: value }], searchable?: boolean, pageSize?: number }',
  expand(input) {
    const parsed = dataTableSchema.safeParse(input.props);
    if (!parsed.success) {
      throw new Error(parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '));
    }
    const size = input.size ?? this.defaultSize;
    return {
      templateId: this.id,
      title: input.title,
      size,
      html: renderHtml(input.title, parsed.data, size),
      css: getBasePrismStyles(),
      jsFunctions: '',
      jsExpressions: [],
      externalScripts: [],
      initialHeight: resolveSizeHeight(size),
    };
  },
  degradeToText(props, title) {
    const parsed = dataTableSchema.safeParse(props);
    if (!parsed.success) return title ?? '[data-table]';
    return degrade(parsed.data, title);
  },
};
