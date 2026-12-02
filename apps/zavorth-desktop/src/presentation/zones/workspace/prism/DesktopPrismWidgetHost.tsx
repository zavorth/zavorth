import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useStore } from '@nanostores/react';
import {
  PRISM_CHANNELS,
  type DesktopWidgetSpec,
} from '../../../../core/prism/contracts.js';
import {
  $desktopWidgets,
  setDesktopWidgetState,
} from '../../../../core/prism/widgetsStore.js';

export interface DesktopPrismWidgetHostProps {
  widgetId?: string;
  spec?: DesktopWidgetSpec;
  fullView?: boolean;
  className?: string;
  onIntent?: (prompt: string) => void;
}

/**
 * Escapes HTML characters for safe template interpolation.
 */
function escapeHtml(str: unknown): string {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Compiles the inner HTML/DOM structure for a living surface based on its
 * specification, template, or custom code.
 */
export function compileWidgetContent(spec: DesktopWidgetSpec, isFullView = false): string {
  const title = spec.title || 'Dynamic Living Surface';
  const report = (spec.report ?? {}) as Record<string, unknown>;

  let customContent = spec.widgetCode || '';

  if (!customContent && spec.template) {
    if (spec.template === 'interactive-choice' || spec.template === 'single-choice' || spec.template === 'multi-choice') {
      const question = (report.question as string) || title;
      const description = (report.description as string) || 'Select preferred options to proceed:';
      const options = (report.options as Array<{ id: string; title: string; sub?: string }>) || [
        { id: 'A', title: 'Option A', sub: 'Standard flow' },
        { id: 'B', title: 'Option B', sub: 'Alternative flow' },
      ];
      const multiSelect = spec.template !== 'single-choice' && report.multiSelect !== false;
      const optionsJson = JSON.stringify(options);
      const defaultSelectedJson = JSON.stringify(report.defaultSelected ?? ['A', 'B']);

      customContent = `
        <div style="padding: 14px 16px; font-family: inherit;">
          <div style="margin-bottom: 10px;">
            <div style="font-size: 0.875rem; font-weight: 600; color: var(--text-heading); letter-spacing: -0.01em;">${escapeHtml(question)}</div>
            <div style="font-size: 0.75rem; color: var(--text-muted); margin-top: 2px;">${escapeHtml(description)}</div>
          </div>
          <div id="options-container" style="display: flex; flex-direction: column; gap: 4px;"></div>
          <div style="display: flex; justify-content: flex-end; align-items: center; gap: 8px; margin-top: 10px; padding-top: 10px; border-top: 1px solid var(--border-divider);">
            <button id="btn-skip" style="background: transparent; border: none; color: var(--text-muted); font-size: 0.75rem; font-weight: 500; cursor: pointer; padding: 4px 10px; border-radius: 9999px;">Skip</button>
            <button id="btn-done" style="background: var(--accent); color: var(--accent-contrast); border: none; font-size: 0.75rem; font-weight: 600; padding: 5px 14px; border-radius: 9999px; cursor: pointer; transition: all 0.15s ease;">Done</button>
          </div>
        </div>
        <script>
          (function() {
            var options = ${optionsJson};
            var isMulti = ${multiSelect};
            var selected = window.PrismState.get('selected') || ${defaultSelectedJson};
            var container = document.getElementById('options-container');

            function render() {
              container.innerHTML = '';
              options.forEach(function(opt, optIdx) {
                var isSel = selected.indexOf(opt.id) !== -1;
                var row = document.createElement('div');
                row.style.display = 'flex';
                row.style.alignItems = 'flex-start';
                row.style.gap = '8px';
                row.style.padding = '8px 10px';
                row.style.borderRadius = '8px';
                row.style.cursor = 'pointer';
                row.style.transition = 'all 0.15s ease';
                row.style.border = isSel ? '1px solid var(--border-selected)' : '1px solid var(--border-normal)';
                row.style.background = isSel ? 'var(--bg-selected)' : 'var(--bg-normal)';

                var badge = document.createElement('div');
                badge.style.width = '20px';
                badge.style.height = '20px';
                badge.style.borderRadius = '5px';
                badge.style.display = 'flex';
                badge.style.alignItems = 'center';
                badge.style.justifyContent = 'center';
                badge.style.fontSize = '10px';
                badge.style.fontWeight = '700';
                badge.style.fontFamily = 'monospace';
                badge.style.flexShrink = '0';
                badge.style.background = isSel ? 'var(--accent)' : 'var(--badge-bg)';
                badge.style.color = isSel ? 'var(--accent-contrast)' : 'var(--text-muted)';
                var rawBadge = String(opt.id || '');
                badge.textContent = rawBadge.length > 0 && rawBadge.length <= 2 ? rawBadge : String(optIdx + 1);

                var textCol = document.createElement('div');
                textCol.style.flex = '1';
                textCol.style.minWidth = '0';

                var titleEl = document.createElement('div');
                titleEl.style.fontSize = '0.8125rem';
                titleEl.style.fontWeight = '500';
                titleEl.style.color = isSel ? 'var(--text-selected)' : 'var(--text-body)';
                titleEl.textContent = opt.title;

                textCol.appendChild(titleEl);
                if (opt.sub) {
                  var subEl = document.createElement('div');
                  subEl.style.fontSize = '0.6875rem';
                  subEl.style.color = 'var(--text-muted)';
                  subEl.style.marginTop = '2px';
                  subEl.textContent = opt.sub;
                  textCol.appendChild(subEl);
                }

                row.appendChild(badge);
                row.appendChild(textCol);

                row.onclick = function() {
                  if (isMulti) {
                    var idx = selected.indexOf(opt.id);
                    if (idx !== -1) {
                      selected.splice(idx, 1);
                    } else {
                      selected.push(opt.id);
                    }
                  } else {
                    selected = [opt.id];
                  }
                  window.PrismState.set({ selected: selected });
                  render();
                };

                container.appendChild(row);
              });
            }

            document.getElementById('btn-done').onclick = function() {
              window.zavorth.send('Confirmed choice: ' + selected.join(', '));
            };

            document.getElementById('btn-skip').onclick = function() {
              window.zavorth.send('Skipped options confirmation');
            };

            render();
          })();
        </script>
      `;
    } else if (spec.template === 'data-table') {
      const columns = (report.columns as Array<{ key: string; label: string; format?: string; align?: string }>) || [
        { key: 'name', label: 'Item Name' },
        { key: 'status', label: 'Status', format: 'badge' },
      ];
      const rows = (report.rows as Array<Record<string, unknown>>) || [];
      const searchable = report.searchable !== false;
      const pageSize = Number((report.pagination as { pageSize?: number })?.pageSize || (isFullView ? 12 : 5));
      const columnsJson = JSON.stringify(columns);
      const rowsJson = JSON.stringify(rows);

      customContent = `
        <div style="padding: 14px; font-family: inherit; display: flex; flex-direction: column; gap: 10px;">
          ${searchable ? `
            <div style="display: flex; align-items: center; justify-content: space-between; gap: 8px;">
              <div style="display: flex; align-items: center; gap: 8px; flex: 1; max-width: 280px; background: var(--bg-normal); border: 1px solid var(--border-normal); border-radius: 8px; padding: 6px 10px;">
                <input id="dt-search" type="text" placeholder="Search ${rows.length} records..." aria-label="Search records" style="border: none; background: transparent; outline: none; width: 100%; color: var(--text-body); font-size: 0.75rem;" />
              </div>
              <span id="dt-count-badge" style="font-size: 0.6875rem; font-weight: 600; padding: 3px 8px; border-radius: 6px; background: var(--badge-bg); color: var(--text-muted); border: 1px solid var(--border-divider);">${rows.length} records</span>
            </div>
          ` : ''}
          <div style="overflow-x: auto; border: 1px solid var(--border-normal); border-radius: 10px; background: var(--bg-card-subtle);">
            <table style="width: 100%; border-collapse: collapse; text-align: left; font-size: 0.75rem;">
              <thead style="background: var(--bg-normal); border-bottom: 1px solid var(--border-divider);">
                <tr id="dt-head-row"></tr>
              </thead>
              <tbody id="dt-body-rows"></tbody>
            </table>
          </div>
          <div style="display: flex; align-items: center; justify-content: space-between; padding-top: 4px; font-size: 0.6875rem; color: var(--text-muted);">
            <span id="dt-page-info">Page 1 of 1</span>
            <div style="display: flex; gap: 6px;">
              <button id="dt-btn-prev" style="background: var(--bg-normal); border: 1px solid var(--border-normal); border-radius: 6px; padding: 4px 10px; color: var(--text-body); font-size: 0.6875rem; cursor: pointer;">Prev</button>
              <button id="dt-btn-next" style="background: var(--bg-normal); border: 1px solid var(--border-normal); border-radius: 6px; padding: 4px 10px; color: var(--text-body); font-size: 0.6875rem; cursor: pointer;">Next</button>
            </div>
          </div>
        </div>
        <script>
          (function() {
            var rawColumns = ${columnsJson};
            var allRows = ${rowsJson};
            var pageSize = ${pageSize};
            var currentPage = 1;
            var searchQuery = '';
            var sortKey = '';
            var sortAsc = true;

            var headRow = document.getElementById('dt-head-row');
            var bodyRows = document.getElementById('dt-body-rows');
            var searchInput = document.getElementById('dt-search');
            var countBadge = document.getElementById('dt-count-badge');
            var pageInfo = document.getElementById('dt-page-info');
            var btnPrev = document.getElementById('dt-btn-prev');
            var btnNext = document.getElementById('dt-btn-next');

            function getFilteredRows() {
              var q = searchQuery.toLowerCase().trim();
              var list = allRows.slice();
              if (q) {
                list = list.filter(function(r) {
                  return Object.keys(r).some(function(k) {
                    return String(r[k] || '').toLowerCase().indexOf(q) !== -1;
                  });
                });
              }
              if (sortKey) {
                list.sort(function(a, b) {
                  var vA = a[sortKey];
                  var vB = b[sortKey];
                  if (typeof vA === 'number' && typeof vB === 'number') {
                    return sortAsc ? vA - vB : vB - vA;
                  }
                  var sA = String(vA || '').toLowerCase();
                  var sB = String(vB || '').toLowerCase();
                  return sortAsc ? sA.localeCompare(sB) : sB.localeCompare(sA);
                });
              }
              return list;
            }

            function renderHeader() {
              headRow.innerHTML = '';
              rawColumns.forEach(function(col) {
                var th = document.createElement('th');
                th.style.padding = '8px 12px';
                th.style.fontWeight = '600';
                th.style.color = 'var(--text-heading)';
                th.style.cursor = 'pointer';
                th.style.userSelect = 'none';
                th.style.textAlign = col.align || 'left';
                var sortIndicator = sortKey === col.key ? (sortAsc ? ' ↑' : ' ↓') : '';
                th.textContent = col.label + sortIndicator;
                th.onclick = function() {
                  if (sortKey === col.key) {
                    sortAsc = !sortAsc;
                  } else {
                    sortKey = col.key;
                    sortAsc = true;
                  }
                  render();
                };
                headRow.appendChild(th);
              });
            }

            function render() {
              renderHeader();
              var filtered = getFilteredRows();
              if (countBadge) countBadge.textContent = filtered.length + ' records';
              var totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
              if (currentPage > totalPages) currentPage = totalPages;
              if (currentPage < 1) currentPage = 1;

              pageInfo.textContent = 'Page ' + currentPage + ' of ' + totalPages;
              btnPrev.disabled = currentPage === 1;
              btnNext.disabled = currentPage === totalPages;
              btnPrev.style.opacity = currentPage === 1 ? '0.4' : '1';
              btnNext.style.opacity = currentPage === totalPages ? '0.4' : '1';

              bodyRows.innerHTML = '';
              var startIdx = (currentPage - 1) * pageSize;
              var pageRows = filtered.slice(startIdx, startIdx + pageSize);

              if (pageRows.length === 0) {
                var emptyTr = document.createElement('tr');
                var emptyTd = document.createElement('td');
                emptyTd.colSpan = rawColumns.length;
                emptyTd.style.textAlign = 'center';
                emptyTd.style.padding = '24px';
                emptyTd.style.color = 'var(--text-muted)';
                emptyTd.textContent = 'No matching records.';
                emptyTr.appendChild(emptyTd);
                bodyRows.appendChild(emptyTr);
                return;
              }

              pageRows.forEach(function(row) {
                var tr = document.createElement('tr');
                tr.style.borderBottom = '1px solid var(--border-divider)';
                tr.style.cursor = 'pointer';
                tr.style.transition = 'background 0.12s ease';
                tr.onmouseenter = function() { tr.style.background = 'var(--bg-normal)'; };
                tr.onmouseleave = function() { tr.style.background = 'transparent'; };

                tr.onclick = function() {
                  window.PrismState.set({ selectedRow: row });
                  var label = row.name || row.title || row.component || row.id || 'record';
                  window.zavorth.send('Selected item: ' + label);
                };

                rawColumns.forEach(function(col) {
                  var td = document.createElement('td');
                  td.style.padding = '8px 12px';
                  td.style.textAlign = col.align || 'left';
                  var val = row[col.key];

                  if (col.format === 'badge') {
                    var sVal = String(val || '').toLowerCase();
                    var badge = document.createElement('span');
                    badge.style.display = 'inline-block';
                    badge.style.padding = '2px 8px';
                    badge.style.borderRadius = '9999px';
                    badge.style.fontSize = '0.625rem';
                    badge.style.fontWeight = '600';
                    badge.style.letterSpacing = '0.02em';
                    badge.style.textTransform = 'uppercase';

                    if (sVal === 'passed' || sVal === 'verified' || sVal === 'active' || sVal === 'ready' || sVal === 'healthy') {
                      badge.style.background = 'rgba(16, 185, 129, 0.15)';
                      badge.style.color = '#10b981';
                    } else if (sVal === 'in_progress' || sVal === 'syncing' || sVal === 'building') {
                      badge.style.background = 'rgba(56, 189, 248, 0.15)';
                      badge.style.color = '#0284c7';
                    } else if (sVal === 'failed' || sVal === 'error') {
                      badge.style.background = 'rgba(239, 68, 68, 0.15)';
                      badge.style.color = '#ef4444';
                    } else {
                      badge.style.background = 'var(--badge-bg)';
                      badge.style.color = 'var(--text-muted)';
                    }
                    badge.textContent = String(val || '');
                    td.appendChild(badge);
                  } else if (col.format === 'number') {
                    td.style.fontFamily = 'monospace';
                    td.textContent = String(val ?? '');
                  } else {
                    td.textContent = String(val ?? '');
                  }

                  tr.appendChild(td);
                });
                bodyRows.appendChild(tr);
              });
            }

            if (searchInput) {
              searchInput.oninput = function() {
                searchQuery = searchInput.value;
                currentPage = 1;
                render();
              };
            }

            btnPrev.onclick = function() {
              if (currentPage > 1) {
                currentPage--;
                render();
              }
            };

            btnNext.onclick = function() {
              var filtered = getFilteredRows();
              var totalPages = Math.ceil(filtered.length / pageSize);
              if (currentPage < totalPages) {
                currentPage++;
                render();
              }
            };

            render();
          })();
        </script>
      `;
    } else if (spec.template === 'timeline-view') {
      const items = (report.items as Array<{
        id: string;
        title: string;
        status?: string;
        timestamp?: string;
        description?: string;
        actor?: string;
        tags?: string[];
      }>) || [];
      const itemsJson = JSON.stringify(items);

      customContent = `
        <div style="padding: 14px; font-family: inherit;">
          <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 12px;">
            <div style="font-size: 0.875rem; font-weight: 600; color: var(--text-heading);">${escapeHtml(title)}</div>
            <span style="font-size: 0.6875rem; font-weight: 600; padding: 2px 8px; border-radius: 9999px; background: var(--badge-bg); color: var(--text-muted); border: 1px solid var(--border-divider);">${items.length} milestones</span>
          </div>
          <div id="timeline-track" style="display: flex; flex-direction: column; gap: 0; position: relative;"></div>
        </div>
        <script>
          (function() {
            var items = ${itemsJson};
            var container = document.getElementById('timeline-track');

            items.forEach(function(item, idx) {
              var isLast = idx === items.length - 1;
              var st = String(item.status || 'pending').toLowerCase();

              var stepRow = document.createElement('div');
              stepRow.style.display = 'flex';
              stepRow.style.gap = '12px';
              stepRow.style.minHeight = '48px';
              stepRow.style.cursor = 'pointer';

              // Rail with dot and connector line
              var rail = document.createElement('div');
              rail.style.display = 'flex';
              rail.style.flexDirection = 'column';
              rail.style.alignItems = 'center';
              rail.style.width = '20px';
              rail.style.flexShrink = '0';

              var dot = document.createElement('div');
              dot.style.width = '16px';
              dot.style.height = '16px';
              dot.style.borderRadius = '50%';
              dot.style.display = 'flex';
              dot.style.alignItems = 'center';
              dot.style.justifyContent = 'center';
              dot.style.fontSize = '9px';
              dot.style.fontWeight = '700';
              dot.style.marginTop = '2px';

              if (st === 'completed') {
                dot.style.background = 'var(--accent)';
                dot.style.color = '#ffffff';
                // A check drawn with borders: the mark is a drawing, not a
                // glyph, and the icon set is unreachable inside a widget
                // sandbox.
                const mark = document.createElement('div');
                mark.style.width = '3px';
                mark.style.height = '6px';
                mark.style.border = 'solid #ffffff';
                mark.style.borderWidth = '0 2px 2px 0';
                mark.style.transform = 'rotate(45deg)';
                mark.style.marginTop = '-2px';
                dot.appendChild(mark);
              } else if (st === 'in_progress') {
                dot.style.background = '#0284c7';
                dot.style.color = '#ffffff';
                dot.textContent = '●';
                dot.style.boxShadow = '0 0 8px rgba(2, 132, 199, 0.6)';
              } else if (st === 'failed') {
                dot.style.background = '#ef4444';
                dot.style.color = '#ffffff';
                // The multiplication sign is a safe typographic cross here.
                dot.textContent = '\u00d7';
              } else {
                dot.style.background = 'var(--bg-normal)';
                dot.style.border = '1px solid var(--border-normal)';
                dot.style.color = 'var(--text-muted)';
                dot.textContent = '○';
              }

              rail.appendChild(dot);

              if (!isLast) {
                var line = document.createElement('div');
                line.style.width = '2px';
                line.style.flex = '1';
                line.style.minHeight = '24px';
                line.style.background = st === 'completed' ? 'var(--accent)' : 'var(--border-divider)';
                line.style.margin = '4px 0';
                rail.appendChild(line);
              }

              // Content
              var content = document.createElement('div');
              content.style.flex = '1';
              content.style.paddingBottom = isLast ? '0' : '14px';

              var header = document.createElement('div');
              header.style.display = 'flex';
              header.style.alignItems = 'center';
              header.style.justifyContent = 'space-between';
              header.style.gap = '8px';

              var titleSpan = document.createElement('span');
              titleSpan.style.fontSize = '0.8125rem';
              titleSpan.style.fontWeight = '600';
              titleSpan.style.color = 'var(--text-heading)';
              titleSpan.textContent = item.title;
              header.appendChild(titleSpan);

              var metaRight = document.createElement('div');
              metaRight.style.display = 'flex';
              metaRight.style.alignItems = 'center';
              metaRight.style.gap = '6px';

              if (item.actor) {
                var actorPill = document.createElement('span');
                actorPill.style.fontSize = '0.625rem';
                actorPill.style.fontWeight = '600';
                actorPill.style.padding = '1px 6px';
                actorPill.style.borderRadius = '4px';
                actorPill.style.background = 'rgba(16, 185, 129, 0.12)';
                actorPill.style.color = 'var(--accent)';
                actorPill.textContent = item.actor;
                metaRight.appendChild(actorPill);
              }

              if (item.timestamp) {
                var timeSpan = document.createElement('span');
                timeSpan.style.fontSize = '0.6875rem';
                timeSpan.style.color = 'var(--text-muted)';
                timeSpan.style.fontFamily = 'monospace';
                timeSpan.textContent = item.timestamp;
                metaRight.appendChild(timeSpan);
              }

              header.appendChild(metaRight);
              content.appendChild(header);

              if (item.description) {
                var descEl = document.createElement('div');
                descEl.style.fontSize = '0.75rem';
                descEl.style.color = 'var(--text-muted)';
                descEl.style.marginTop = '4px';
                descEl.textContent = item.description;
                content.appendChild(descEl);
              }

              stepRow.onclick = function() {
                window.PrismState.set({ activeMilestone: item.id });
                window.zavorth.send('Inspecting milestone: ' + item.title);
              };

              stepRow.appendChild(rail);
              stepRow.appendChild(content);
              container.appendChild(stepRow);
            });
          })();
        </script>
      `;
    } else if (spec.template === 'simulator' || spec.template === 'slider') {
      const label = (report.label as string) || (report.title as string) || title;
      const min = Number(report.min ?? 1);
      const max = Number(report.max ?? 100);
      const step = Number(report.step ?? 1);
      const initialVal = Number(report.initialValue ?? report.defaultVal ?? Math.round((min + max) / 2));
      const unit = (report.unit as string) || 'instances';
      const formulaName = (report.formulaDescription as string) || 'Live Resource Sizing Model';

      customContent = `
        <div style="padding: 16px; font-family: inherit;">
          <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 4px;">
            <div style="font-size: 0.875rem; font-weight: 600; color: var(--text-heading);">${escapeHtml(label)}</div>
            <span id="sim-value-badge" style="font-size: 0.8125rem; font-weight: 700; font-family: monospace; color: var(--accent); background: var(--bg-selected); padding: 2px 8px; border-radius: 6px; border: 1px solid var(--border-selected);">${initialVal} ${escapeHtml(unit)}</span>
          </div>
          <div style="font-size: 0.6875rem; color: var(--text-muted); margin-bottom: 12px;">${escapeHtml(formulaName)}</div>

          <div style="display: flex; align-items: center; gap: 12px; margin-bottom: 16px;">
            <span style="font-size: 0.6875rem; color: var(--text-muted); font-mono;">${min}</span>
            <input id="sim-range" type="range" min="${min}" max="${max}" step="${step}" value="${initialVal}" style="flex: 1; accent-color: var(--accent); cursor: pointer;" />
            <span style="font-size: 0.6875rem; color: var(--text-muted); font-mono;">${max}</span>
          </div>

          <!-- Dynamic Output Metrics Grid -->
          <div style="display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin-bottom: 14px;">
            <div style="background: var(--bg-normal); border: 1px solid var(--border-normal); border-radius: 8px; padding: 8px; text-align: center;">
              <div style="font-size: 0.625rem; text-transform: uppercase; color: var(--text-muted); font-weight: 600;">Throughput</div>
              <div id="sim-metric-ops" style="font-size: 1rem; font-weight: 700; color: var(--text-heading); font-family: monospace; margin-top: 2px;">--</div>
            </div>
            <div style="background: var(--bg-normal); border: 1px solid var(--border-normal); border-radius: 8px; padding: 8px; text-align: center;">
              <div style="font-size: 0.625rem; text-transform: uppercase; color: var(--text-muted); font-weight: 600;">Est. Latency</div>
              <div id="sim-metric-latency" style="font-size: 1rem; font-weight: 700; color: #10b981; font-family: monospace; margin-top: 2px;">--</div>
            </div>
            <div style="background: var(--bg-normal); border: 1px solid var(--border-normal); border-radius: 8px; padding: 8px; text-align: center;">
              <div style="font-size: 0.625rem; text-transform: uppercase; color: var(--text-muted); font-weight: 600;">Est. Memory</div>
              <div id="sim-metric-mem" style="font-size: 1rem; font-weight: 700; color: var(--text-heading); font-family: monospace; margin-top: 2px;">--</div>
            </div>
          </div>

          <div style="display: flex; justify-content: flex-end; gap: 8px;">
            <button id="sim-btn-apply" style="background: var(--accent); color: #ffffff; border: none; font-size: 0.75rem; font-weight: 600; padding: 6px 16px; border-radius: 9999px; cursor: pointer; transition: all 0.15s ease;">Apply Configuration</button>
          </div>
        </div>
        <script>
          (function() {
            var slider = document.getElementById('sim-range');
            var valBadge = document.getElementById('sim-value-badge');
            var metricOps = document.getElementById('sim-metric-ops');
            var metricLatency = document.getElementById('sim-metric-latency');
            var metricMem = document.getElementById('sim-metric-mem');
            var btnApply = document.getElementById('sim-btn-apply');
            var unit = ${JSON.stringify(unit)};

            function updateOutputs(val) {
              valBadge.textContent = val + ' ' + unit;
              var ops = val * 1250;
              metricOps.textContent = ops.toLocaleString() + ' req/s';
              var latency = Math.max(1.8, (42 / Math.sqrt(val))).toFixed(1);
              metricLatency.textContent = latency + ' ms';
              var mem = (val * 1.5).toFixed(1);
              metricMem.textContent = mem + ' GB';

              window.PrismState.set({
                sliderValue: val,
                throughputReqSec: ops,
                latencyMs: latency,
                memoryGb: mem
              });
            }

            slider.oninput = function() {
              updateOutputs(Number(slider.value));
            };

            btnApply.onclick = function() {
              window.zavorth.send('Applied parameter configuration: ' + slider.value + ' ' + unit);
            };

            updateOutputs(Number(slider.value));
          })();
        </script>
      `;
    } else if (spec.template === 'quiz') {
      const question = (report.question as string) || title;
      const options = (report.options as Array<{ id: string; label: string; isCorrect?: boolean }>) || [];
      const explanation = (report.explanation as string) || 'Instant automated verification via domain rules.';
      const optionsJson = JSON.stringify(options);

      customContent = `
        <div style="padding: 16px; font-family: inherit;">
          <div style="font-size: 0.9375rem; font-weight: 600; color: var(--text-heading); margin-bottom: 12px;">${escapeHtml(question)}</div>
          <div id="quiz-opts" style="display: flex; flex-direction: column; gap: 8px;"></div>
          <div id="quiz-explanation" style="display: none; margin-top: 12px; padding: 10px 12px; border-radius: 8px; font-size: 0.75rem; line-height: 1.4; border: 1px solid var(--border-divider);">
            <div id="quiz-result-title" style="font-weight: 700; margin-bottom: 2px;"></div>
            <div style="color: var(--text-muted);">${escapeHtml(explanation)}</div>
          </div>
        </div>
        <script>
          (function() {
            var options = ${optionsJson};
            var container = document.getElementById('quiz-opts');
            var expBox = document.getElementById('quiz-explanation');
            var resultTitle = document.getElementById('quiz-result-title');

            options.forEach(function(opt, idx) {
              var btn = document.createElement('button');
              btn.style.display = 'flex';
              btn.style.alignItems = 'center';
              btn.style.gap = '10px';
              btn.style.padding = '10px 12px';
              btn.style.borderRadius = '10px';
              btn.style.cursor = 'pointer';
              btn.style.transition = 'all 0.15s ease';
              btn.style.border = '1px solid var(--border-normal)';
              btn.style.background = 'var(--bg-normal)';
              btn.style.width = '100%';
              btn.style.textAlign = 'left';

              var letter = document.createElement('span');
              letter.style.width = '20px';
              letter.style.height = '20px';
              letter.style.borderRadius = '5px';
              letter.style.display = 'flex';
              letter.style.alignItems = 'center';
              letter.style.justifyContent = 'center';
              letter.style.fontSize = '10px';
              letter.style.fontWeight = '700';
              letter.style.fontFamily = 'monospace';
              letter.style.background = 'var(--badge-bg)';
              letter.style.color = 'var(--text-muted)';
              letter.textContent = String.fromCharCode(65 + idx);

              var textSpan = document.createElement('span');
              textSpan.style.fontSize = '0.8125rem';
              textSpan.style.fontWeight = '500';
              textSpan.style.color = 'var(--text-body)';
              textSpan.textContent = opt.label;

              btn.appendChild(letter);
              btn.appendChild(textSpan);

              btn.onclick = function() {
                var isRight = !!opt.isCorrect;
                // Disable all
                container.querySelectorAll('button').forEach(function(b) {
                  b.disabled = true;
                  b.style.cursor = 'default';
                });

                if (isRight) {
                  btn.style.borderColor = 'rgba(16, 185, 129, 0.6)';
                  btn.style.background = 'rgba(16, 185, 129, 0.12)';
                  letter.style.background = '#10b981';
                  letter.style.color = '#ffffff';
                  resultTitle.textContent = 'Correct!';
                  resultTitle.style.color = '#10b981';
                  expBox.style.background = 'rgba(16, 185, 129, 0.08)';
                  expBox.style.borderColor = 'rgba(16, 185, 129, 0.3)';
                } else {
                  btn.style.borderColor = 'rgba(239, 68, 68, 0.6)';
                  btn.style.background = 'rgba(239, 68, 68, 0.12)';
                  letter.style.background = '#ef4444';
                  letter.style.color = '#ffffff';
                  resultTitle.textContent = 'Incorrect';
                  resultTitle.style.color = '#ef4444';
                  expBox.style.background = 'rgba(239, 68, 68, 0.08)';
                  expBox.style.borderColor = 'rgba(239, 68, 68, 0.3)';
                }
                expBox.style.display = 'block';

                window.PrismState.set({ answered: opt.id, isCorrect: isRight });
                window.zavorth.send('Answered ' + opt.label + ' (' + (isRight ? 'correct' : 'incorrect') + ')');
              };

              container.appendChild(btn);
            });
          })();
        </script>
      `;
    } else if (spec.template === 'map-view') {
      const markers = (report.markers as Array<{ lat: number; lng: number; title: string; color?: string; description?: string }>) || [
        { lat: 40.7128, lng: -74.006, title: 'Mesh Cluster Alpha', description: 'Primary edge ingress gateway' },
        { lat: 37.7749, lng: -122.4194, title: 'Model Worker Pod', description: 'Local GPU acceleration node' },
      ];
      const markersJson = JSON.stringify(markers);

      customContent = `
        <div style="padding: 14px; font-family: inherit;">
          <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px;">
            <div style="font-size: 0.875rem; font-weight: 600; color: var(--text-heading);">${escapeHtml(title)}</div>
            <span style="font-size: 0.6875rem; font-weight: 600; padding: 2px 8px; border-radius: 9999px; background: var(--badge-bg); color: var(--text-muted); border: 1px solid var(--border-divider);">${markers.length} tactical nodes</span>
          </div>
          <div style="position: relative; width: 100%; height: 220px; background: #0c121e; border-radius: 10px; overflow: hidden; border: 1px solid var(--border-normal);">
            <canvas id="radarCanvas" width="500" height="220" style="width: 100%; height: 100%; display: block;"></canvas>
            <div id="radar-tooltip" style="position: absolute; bottom: 8px; left: 8px; right: 8px; background: rgba(15, 23, 42, 0.9); backdrop-filter: blur(8px); border: 1px solid rgba(255, 255, 255, 0.1); border-radius: 6px; padding: 6px 10px; font-size: 0.6875rem; color: #f8fafc; display: flex; justify-content: space-between; align-items: center;">
              <span id="tooltip-title">Hover or tap radar waypoint</span>
              <span id="tooltip-coord" style="font-family: monospace; color: #38bdf8;">GRID: ACTIVE</span>
            </div>
          </div>
        </div>
        <script>
          (function() {
            var canvas = document.getElementById('radarCanvas');
            var ctx = canvas.getContext('2d');
            var tooltipTitle = document.getElementById('tooltip-title');
            var tooltipCoord = document.getElementById('tooltip-coord');
            var markers = ${markersJson};

            var w = canvas.width;
            var h = canvas.height;
            var angle = 0;

            function drawRadar() {
              ctx.clearRect(0, 0, w, h);
              var cx = w / 2;
              var cy = h / 2;
              var maxR = Math.min(cx, cy) - 16;

              // Grid rings
              ctx.strokeStyle = 'rgba(56, 189, 248, 0.15)';
              ctx.lineWidth = 1;
              [0.25, 0.5, 0.75, 1.0].forEach(function(factor) {
                ctx.beginPath();
                ctx.arc(cx, cy, maxR * factor, 0, Math.PI * 2);
                ctx.stroke();
              });

              // Crosshairs
              ctx.beginPath();
              ctx.moveTo(cx - maxR, cy);
              ctx.lineTo(cx + maxR, cy);
              ctx.moveTo(cx, cy - maxR);
              ctx.lineTo(cx, cy + maxR);
              ctx.stroke();

              // Radar sweep beam
              ctx.save();
              ctx.beginPath();
              ctx.moveTo(cx, cy);
              ctx.arc(cx, cy, maxR, angle, angle + 0.35);
              ctx.closePath();
              var grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, maxR);
              grad.addColorStop(0, 'rgba(16, 185, 129, 0.35)');
              grad.addColorStop(1, 'rgba(16, 185, 129, 0.0)');
              ctx.fillStyle = grad;
              ctx.fill();
              ctx.restore();

              // Markers
              markers.forEach(function(m, i) {
                var offset = (i + 1) / (markers.length + 1);
                var mx = cx + Math.cos(offset * Math.PI * 2 - Math.PI / 4) * (maxR * 0.65);
                var my = cy + Math.sin(offset * Math.PI * 2 - Math.PI / 4) * (maxR * 0.65);

                ctx.beginPath();
                ctx.arc(mx, my, 4, 0, Math.PI * 2);
                ctx.fillStyle = '#10b981';
                ctx.fill();

                ctx.beginPath();
                ctx.arc(mx, my, 8, 0, Math.PI * 2);
                ctx.strokeStyle = 'rgba(16, 185, 129, 0.5)';
                ctx.stroke();

                ctx.fillStyle = '#ffffff';
                ctx.font = '9px monospace';
                ctx.fillText(m.title, mx + 8, my - 2);
              });

              angle += 0.03;
              requestAnimationFrame(drawRadar);
            }

            canvas.onclick = function() {
              if (markers.length > 0) {
                var m = markers[0];
                tooltipTitle.textContent = m.title + ' — ' + (m.description || '');
                tooltipCoord.textContent = m.lat.toFixed(2) + ', ' + m.lng.toFixed(2);
                window.PrismState.set({ selectedNode: m });
                window.zavorth.send('Inspecting waypoint ' + m.title);
              }
            };

            drawRadar();
          })();
        </script>
      `;
    } else if (spec.template === 'metric-card') {
      const metric = spec.report?.value ?? spec.report?.metric ?? '100%';
      const subtitle = spec.report?.label ?? spec.report?.subtitle ?? 'All systems operational';
      const delta = spec.report?.delta as string || '+14.2% vs last cycle';

      customContent = `
        <div style="display:flex; flex-direction:column; justify-content:center; align-items:center; height:100%; text-align:center; padding: 24px; font-family: inherit;">
          <div style="font-size: 0.75rem; text-transform: uppercase; letter-spacing: 0.05em; color: var(--text-muted); font-weight:600;">${escapeHtml(title)}</div>
          <div style="font-size: 2.5rem; font-weight: 700; color: var(--accent); margin: 8px 0; font-family: monospace;">${escapeHtml(metric)}</div>
          <div style="display: flex; align-items: center; gap: 6px; font-size: 0.75rem; color: #10b981; font-weight: 500; margin-bottom: 4px;">
            <span>↑</span>
            <span>${escapeHtml(delta)}</span>
          </div>
          <div style="font-size: 0.8125rem; color: var(--text-muted);">${escapeHtml(subtitle)}</div>
        </div>
      `;
    } else if (spec.template === 'chart-view') {
      customContent = `
        <div style="padding: 16px; font-family: inherit;">
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px;">
            <div style="font-size: 0.875rem; font-weight: 600; color: var(--text-heading);">${escapeHtml(title)}</div>
            <span style="font-size: 0.6875rem; color: #10b981; font-weight: 600;">Active Telemetry</span>
          </div>
          <div style="display: flex; align-items: flex-end; gap: 8px; height: 140px; padding: 8px; border-bottom: 1px solid var(--border-divider);">
            <div style="flex:1; height: 40%; background: var(--accent); border-radius: 4px 4px 0 0;" title="Mon"></div>
            <div style="flex:1; height: 65%; background: var(--accent); border-radius: 4px 4px 0 0;" title="Tue"></div>
            <div style="flex:1; height: 85%; background: var(--accent); border-radius: 4px 4px 0 0;" title="Wed"></div>
            <div style="flex:1; height: 55%; background: var(--accent); border-radius: 4px 4px 0 0;" title="Thu"></div>
            <div style="flex:1; height: 95%; background: var(--accent); border-radius: 4px 4px 0 0;" title="Fri"></div>
          </div>
          <div style="display: flex; justify-content: space-between; font-size: 0.6875rem; color: var(--text-muted); margin-top: 6px;">
            <span>Mon</span><span>Tue</span><span>Wed</span><span>Thu</span><span>Fri</span>
          </div>
        </div>
      `;
    } else if (spec.template === 'interactive-form') {
      customContent = `
        <div style="padding: 16px; font-family: inherit;">
          <div style="font-size: 0.875rem; font-weight: 600; color: var(--text-heading); margin-bottom: 8px;">${escapeHtml(title)}</div>
          <div style="display: flex; flex-direction: column; gap: 10px;">
            <input id="action-input" type="text" placeholder="Type instructions or parameter..." style="width:100%; padding: 8px 12px; background: var(--bg-normal); border: 1px solid var(--border-normal); border-radius: 8px; color: var(--text-heading); font-size: 0.8125rem; outline: none;" />
            <button onclick="submitAction()" style="padding: 8px 14px; background: var(--accent); border: none; border-radius: 8px; color: #ffffff; font-weight: 600; font-size: 0.8125rem; cursor: pointer;">Execute Action</button>
          </div>
        </div>
        <script>
          function submitAction() {
            var val = document.getElementById('action-input').value;
            if (val) {
              window.zavorth.send(val);
            }
          }
        </script>
      `;
    } else if (spec.template === 'streaming-chart') {
      customContent = `
        <div style="padding: 16px; font-family: inherit;">
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px;">
            <div>
              <div style="font-size: 0.875rem; font-weight: 600; color: var(--text-heading);">${escapeHtml(title)}</div>
              <div style="font-size: 0.75rem; color: var(--text-muted); margin-top: 2px;">Real-Time Rolling Telemetry</div>
            </div>
            <div style="display: flex; align-items: center; gap: 8px;">
              <span id="stream-rate" style="font-family: monospace; font-size: 0.75rem; color: #10b981; font-weight: 600;">32 ops/s</span>
              <span style="display: inline-block; width: 8px; height: 8px; border-radius: 50%; background: #10b981;"></span>
            </div>
          </div>
          <canvas id="stream-canvas" width="600" height="160" style="width: 100%; height: 160px; background: var(--bg-normal); border: 1px solid var(--border-normal); border-radius: 8px;"></canvas>
          <div style="display: flex; justify-content: space-between; font-size: 0.6875rem; color: var(--text-muted); margin-top: 6px;">
            <span>-60s</span><span>-30s</span><span style="color: #10b981; font-weight: 600;">NOW</span>
          </div>
        </div>
        <script>
          (function() {
            var canvas = document.getElementById('stream-canvas');
            if (!canvas) return;
            var ctx = canvas.getContext('2d');
            var points = [];
            var maxPoints = 50;
            for (var i = 0; i < maxPoints; i++) {
              points.push(40 + Math.sin(i * 0.3) * 20 + Math.random() * 15);
            }

            function draw() {
              var w = canvas.width;
              var h = canvas.height;
              ctx.clearRect(0, 0, w, h);

              ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
              ctx.lineWidth = 1;
              for (var y = 30; y < h; y += 40) {
                ctx.beginPath();
                ctx.moveTo(0, y);
                ctx.lineTo(w, y);
                ctx.stroke();
              }

              var grad = ctx.createLinearGradient(0, 0, 0, h);
              grad.addColorStop(0, 'rgba(16, 185, 129, 0.35)');
              grad.addColorStop(1, 'rgba(16, 185, 129, 0.0)');

              ctx.beginPath();
              var step = w / (maxPoints - 1);
              ctx.moveTo(0, h - points[0]);
              for (var j = 1; j < points.length; j++) {
                ctx.lineTo(j * step, h - points[j]);
              }
              ctx.lineTo(w, h);
              ctx.lineTo(0, h);
              ctx.closePath();
              ctx.fillStyle = grad;
              ctx.fill();

              ctx.beginPath();
              ctx.moveTo(0, h - points[0]);
              for (var k = 1; k < points.length; k++) {
                ctx.lineTo(k * step, h - points[k]);
              }
              ctx.strokeStyle = '#10b981';
              ctx.lineWidth = 2.5;
              ctx.stroke();

              var lastX = (points.length - 1) * step;
              var lastY = h - points[points.length - 1];
              ctx.beginPath();
              ctx.arc(lastX, lastY, 4, 0, Math.PI * 2);
              ctx.fillStyle = '#ffffff';
              ctx.fill();
              ctx.strokeStyle = '#10b981';
              ctx.lineWidth = 2;
              ctx.stroke();
            }

            draw();

            var timer = setInterval(function() {
              var next = 40 + Math.sin(Date.now() * 0.003) * 25 + Math.random() * 20;
              points.shift();
              points.push(next);
              draw();
              var rate = document.getElementById('stream-rate');
              if (rate) {
                rate.textContent = Math.round(next * 1.5) + ' ops/s';
              }
            }, 800);

            window.addEventListener('unload', function() { clearInterval(timer); });
          })();
        </script>
      `;
    } else if (spec.template === '3d-model' || spec.template === 'threejs') {
      customContent = `
        <div style="padding: 16px; font-family: inherit;">
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
            <div style="font-size: 0.875rem; font-weight: 600; color: var(--text-heading);">${escapeHtml(title)}</div>
            <span style="font-size: 0.6875rem; color: #8b5cf6; font-weight: 600; font-family: monospace;">Interactive 3D Mesh</span>
          </div>
          <canvas id="three-canvas" width="600" height="220" style="width: 100%; height: 220px; background: #07080c; border: 1px solid var(--border-normal); border-radius: 8px; cursor: grab;"></canvas>
          <div style="display: flex; justify-content: space-between; font-size: 0.6875rem; color: var(--text-muted); margin-top: 6px;">
            <span>Drag to rotate viewport</span>
            <span style="font-family: monospace;">Geometry: Torus Wireframe (24x12)</span>
          </div>
        </div>
        <script>
          (function() {
            var canvas = document.getElementById('three-canvas');
            if (!canvas) return;
            var ctx = canvas.getContext('2d');
            var rotX = 0.4;
            var rotY = 0.6;
            var isDragging = false;
            var lastMouseX = 0;
            var lastMouseY = 0;

            canvas.addEventListener('mousedown', function(e) {
              isDragging = true;
              lastMouseX = e.clientX;
              lastMouseY = e.clientY;
              canvas.style.cursor = 'grabbing';
            });
            window.addEventListener('mouseup', function() {
              isDragging = false;
              if (canvas) canvas.style.cursor = 'grab';
            });
            window.addEventListener('mousemove', function(e) {
              if (!isDragging) return;
              var dx = e.clientX - lastMouseX;
              var dy = e.clientY - lastMouseY;
              rotY += dx * 0.01;
              rotX += dy * 0.01;
              lastMouseX = e.clientX;
              lastMouseY = e.clientY;
              draw();
            });

            function project(x, y, z, cx, cy, fov) {
              var radY = rotY;
              var radX = rotX;
              var x1 = x * Math.cos(radY) + z * Math.sin(radY);
              var z1 = -x * Math.sin(radY) + z * Math.cos(radY);
              var y2 = y * Math.cos(radX) - z1 * Math.sin(radX);
              var z2 = y * Math.sin(radX) + z1 * Math.cos(radX);

              var distance = 300 + z2;
              if (distance < 10) distance = 10;
              var factor = fov / distance;
              return {
                x: cx + x1 * factor,
                y: cy + y2 * factor,
                z: z2
              };
            }

            function draw() {
              var w = canvas.width;
              var h = canvas.height;
              var cx = w / 2;
              var cy = h / 2;
              ctx.fillStyle = '#07080c';
              ctx.fillRect(0, 0, w, h);

              var R = 70;
              var r = 26;
              var segU = 20;
              var segV = 10;

              ctx.strokeStyle = 'rgba(139, 92, 246, 0.75)';
              ctx.lineWidth = 1.2;

              for (var u = 0; u < segU; u++) {
                var theta = (u / segU) * Math.PI * 2;
                var nextTheta = ((u + 1) / segU) * Math.PI * 2;
                for (var v = 0; v < segV; v++) {
                  var phi = (v / segV) * Math.PI * 2;
                  var nextPhi = ((v + 1) / segV) * Math.PI * 2;

                  var x0 = (R + r * Math.cos(phi)) * Math.cos(theta);
                  var y0 = (R + r * Math.cos(phi)) * Math.sin(theta);
                  var z0 = r * Math.sin(phi);

                  var x1 = (R + r * Math.cos(nextPhi)) * Math.cos(theta);
                  var y1 = (R + r * Math.cos(nextPhi)) * Math.sin(theta);
                  var z1 = r * Math.sin(nextPhi);

                  var p0 = project(x0, y0, z0, cx, cy, 300);
                  var p1 = project(x1, y1, z1, cx, cy, 300);

                  ctx.beginPath();
                  ctx.moveTo(p0.x, p0.y);
                  ctx.lineTo(p1.x, p1.y);
                  ctx.stroke();
                }
              }
            }

            draw();
            var animTimer = setInterval(function() {
              if (!isDragging) {
                rotY += 0.015;
                draw();
              }
            }, 50);

            window.addEventListener('unload', function() { clearInterval(animTimer); });
          })();
        </script>
      `;
    } else if (spec.template === 'canvas-studio') {
      customContent = `
        <div style="padding: 16px; font-family: inherit;">
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px;">
            <div>
              <div style="font-size: 0.875rem; font-weight: 600; color: var(--text-heading);">${escapeHtml(title)}</div>
              <div style="font-size: 0.75rem; color: var(--text-muted); margin-top: 2px;">Canvas Studio Board & Topology Mesh</div>
            </div>
            <span style="font-size: 0.6875rem; color: #10b981; font-weight: 600; background: rgba(16, 185, 129, 0.1); padding: 2px 8px; border-radius: 9999px;">2D Active Mesh</span>
          </div>
          <canvas id="canvas-board" width="600" height="200" style="width: 100%; height: 200px; background: var(--bg-normal); border: 1px solid var(--border-normal); border-radius: 8px; cursor: default;"></canvas>
          <div style="display: flex; justify-content: space-between; font-size: 0.6875rem; color: var(--text-muted); margin-top: 6px;">
            <span>Nodes: Gateway Node, Vault Guard, Vector Store</span>
            <span>Encrypted IPC Link Active</span>
          </div>
        </div>
        <script>
          (function() {
            var canvas = document.getElementById('canvas-board');
            if (!canvas) return;
            var ctx = canvas.getContext('2d');
            var w = canvas.width;
            var h = canvas.height;

            var rootStyles = getComputedStyle(document.documentElement);
            var successTone = (rootStyles.getPropertyValue('--prism-success') || '').trim() || 'rgb(16, 185, 129)';
            var accentTone = (rootStyles.getPropertyValue('--accent') || '').trim() || 'rgb(139, 92, 246)';
            var infoTone = (rootStyles.getPropertyValue('--prism-info') || '').trim() || 'rgb(59, 130, 246)';
            var nodes = [
              { id: 'node_gw', label: 'Gateway Node', x: 80, y: 100, tone: successTone },
              { id: 'node_sec', label: 'Vault Guard', x: 300, y: 60, tone: accentTone },
              { id: 'node_db', label: 'Vector Store', x: 480, y: 130, tone: infoTone }
            ];

            function draw() {
              ctx.clearRect(0, 0, w, h);

              ctx.lineWidth = 2;
              ctx.strokeStyle = 'rgba(255, 255, 255, 0.15)';
              ctx.setLineDash([4, 4]);

              ctx.beginPath();
              ctx.moveTo(nodes[0].x, nodes[0].y);
              ctx.lineTo(nodes[1].x, nodes[1].y);
              ctx.stroke();

              ctx.beginPath();
              ctx.moveTo(nodes[1].x, nodes[1].y);
              ctx.lineTo(nodes[2].x, nodes[2].y);
              ctx.stroke();

              ctx.setLineDash([]);

              nodes.forEach(function(node) {
                ctx.fillStyle = 'rgba(20, 24, 35, 0.9)';
                ctx.strokeStyle = node.tone;
                ctx.lineWidth = 1.5;
                var nw = 120;
                var nh = 40;
                var nx = node.x - nw / 2;
                var ny = node.y - nh / 2;

                ctx.beginPath();
                ctx.roundRect(nx, ny, nw, nh, 8);
                ctx.fill();
                ctx.stroke();

                ctx.beginPath();
                ctx.arc(nx + 14, node.y, 4, 0, Math.PI * 2);
                ctx.fillStyle = node.tone;
                ctx.fill();

                ctx.fillStyle = '#ffffff';
                ctx.font = '600 11px sans-serif';
                ctx.fillText(node.label, nx + 26, node.y + 4);
              });
            }

            draw();
          })();
        </script>
      `;
    } else if (spec.template === 'media-embed') {
      customContent = `
        <div style="padding: 16px; font-family: inherit;">
          <div style="font-size: 0.875rem; font-weight: 600; color: var(--text-heading); margin-bottom: 8px;">${escapeHtml(title)}</div>
          <div style="width: 100%; height: 180px; background: #000000; border-radius: 8px; display: flex; flex-direction: column; align-items: center; justify-content: center; position: relative; overflow: hidden; border: 1px solid var(--border-normal);">
            <div style="width: 48px; height: 48px; border-radius: 50%; background: rgba(255, 255, 255, 0.2); display: flex; align-items: center; justify-content: center; backdrop-blur: 8px; cursor: pointer;">
              <div style="width: 0; height: 0; border-top: 8px solid transparent; border-bottom: 8px solid transparent; border-left: 14px solid #ffffff; margin-left: 3px;"></div>
            </div>
            <div style="position: absolute; bottom: 8px; left: 12px; right: 12px; display: flex; align-items: center; justify-content: space-between; color: #a1a1aa; font-size: 0.6875rem;">
              <span>00:00 / 02:45</span>
              <span>1080p 60fps</span>
            </div>
          </div>
        </div>
      `;
    } else {
      customContent = `
        <div style="padding: 20px; font-family: inherit;">
          <div style="font-size: 0.875rem; font-weight: 600; color: var(--text-heading);">${escapeHtml(title)}</div>
          <pre style="margin-top: 8px; font-size: 0.75rem; color: var(--text-muted); background: var(--bg-normal); padding: 10px; border-radius: 8px; overflow: auto;">${escapeHtml(JSON.stringify(spec.report ?? {}, null, 2))}</pre>
        </div>
      `;
    }
  }

  if (!customContent) {
    customContent = `
      <div style="padding: 20px; font-family: inherit;">
        <div style="font-size: 0.875rem; font-weight: 600; color: var(--text-heading);">${escapeHtml(title)}</div>
        <p style="font-size: 0.75rem; color: var(--text-muted); margin-top: 4px;">Dynamic living surface ready for interaction.</p>
      </div>
    `;
  }

  return customContent;
}

/**
 * Generates the complete sandboxed HTML payload for living surfaces,
 * embedding the Universal Bidirectional Bridge, snapshot listener, and CSS variables.
 */
function buildSandboxHtml(spec: DesktopWidgetSpec, mountToken: string, isFullView: boolean, isDark: boolean): string {
  const initialStateJson = JSON.stringify(spec.state ?? {});
  const title = spec.title || 'Dynamic Living Surface';
  const customContent = compileWidgetContent(spec, isFullView);

  return `<!DOCTYPE html>
<html lang="en" class="${isDark ? 'dark' : ''}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'self' 'unsafe-inline' 'unsafe-eval' data: blob:; frame-src https: blob: data:; img-src https: data: blob:; connect-src https: wss:; style-src 'self' 'unsafe-inline' https:; font-src 'self' data: https:; script-src 'self' 'unsafe-inline' 'unsafe-eval' https: blob:;" />
  <style>
    :root {
      color-scheme: light;
      --text-heading: #18181b;
      --text-body: #27272a;
      --text-muted: #71717a;
      --text-selected: #09090b;
      --badge-bg: rgba(0, 0, 0, 0.05);
      --border-normal: rgba(0, 0, 0, 0.08);
      --bg-normal: transparent;
      --bg-card-subtle: rgba(0, 0, 0, 0.02);
      --border-selected: rgba(24, 24, 27, 0.24);
      --bg-selected: rgba(24, 24, 27, 0.06);
      --border-divider: rgba(0, 0, 0, 0.08);
      --accent: #18181b;
      --accent-contrast: #ffffff;
    }
    html.dark {
      color-scheme: dark;
      --text-heading: #f4f4f5;
      --text-body: #d4d4d8;
      --text-muted: #a1a1aa;
      --text-selected: #fafafa;
      --badge-bg: rgba(255, 255, 255, 0.07);
      --border-normal: transparent;
      --bg-normal: transparent;
      --bg-card-subtle: rgba(255, 255, 255, 0.03);
      --border-selected: rgba(255, 255, 255, 0.16);
      --bg-selected: rgba(255, 255, 255, 0.06);
      --border-divider: rgba(255, 255, 255, 0.08);
      --accent: #e4e4e7;
      --accent-contrast: #18181b;
    }
    /* Zavorth Prism Design Kit for free-form widgetCode */
    :root {
      --prism-surface: rgba(0, 0, 0, 0.025);
      --prism-surface-raised: rgba(0, 0, 0, 0.045);
      --prism-border: rgba(0, 0, 0, 0.1);
      --prism-success: #10b981;
      --prism-warning: #f59e0b;
      --prism-danger: #ef4444;
      --prism-info: #3b82f6;
    }
    html.dark {
      --prism-surface: rgba(255, 255, 255, 0.03);
      --prism-surface-raised: rgba(255, 255, 255, 0.06);
      --prism-border: rgba(255, 255, 255, 0.1);
    }
    .zv-card {
      background: var(--prism-surface);
      border: 1px solid var(--prism-border);
      border-radius: 14px;
      padding: 16px;
    }
    .zv-row { display: flex; align-items: center; gap: 10px; }
    .zv-between { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
    .zv-col { display: flex; flex-direction: column; gap: 10px; }
    .zv-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px; }
    .zv-title { font-size: 13.5px; font-weight: 600; color: var(--text-heading); letter-spacing: -0.01em; }
    .zv-muted { font-size: 11.5px; color: var(--text-muted); }
    .zv-kpi { font-size: 22px; font-weight: 700; font-family: ui-monospace, monospace; color: var(--text-heading); }
    .zv-badge {
      display: inline-flex; align-items: center; gap: 4px;
      padding: 2px 8px; border-radius: 9999px; font-size: 10.5px; font-weight: 600;
      background: var(--prism-surface-raised); border: 1px solid var(--prism-border); color: var(--text-body);
    }
    .zv-btn {
      display: inline-flex; align-items: center; justify-content: center; gap: 6px;
      padding: 6px 12px; border-radius: 10px; font-size: 12px; font-weight: 500;
      background: var(--prism-surface-raised); border: 1px solid var(--prism-border);
      color: var(--text-heading); cursor: pointer; transition: opacity 0.15s ease, background 0.15s ease;
    }
    .zv-btn:hover { opacity: 0.88; }
    .zv-btn-primary {
      background: var(--accent); color: var(--accent-contrast); border-color: transparent; font-weight: 600;
    }
    .zv-input {
      width: 100%; padding: 7px 10px; border-radius: 10px; font-size: 12.5px;
      background: var(--prism-surface); border: 1px solid var(--prism-border);
      color: var(--text-heading); outline: none;
    }
    .zv-input:focus { border-color: var(--border-selected); }
    .zv-slider { width: 100%; accent-color: var(--accent); cursor: pointer; }
    *, *::before, *::after { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      width: 100%;
      height: auto;
      min-height: 0;
      background: transparent;
      color: var(--text-body);
      font-family: ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
      font-size: 13px;
      line-height: 1.5;
      overflow: hidden;
      scrollbar-width: none;
      -ms-overflow-style: none;
    }
    html::-webkit-scrollbar, body::-webkit-scrollbar {
      display: none;
    }
    #prism-root {
      width: 100%;
      height: auto;
      box-sizing: border-box;
      display: block;
    }
  </style>
  <script>
    (function() {
      var MOUNT_TOKEN = ${JSON.stringify(mountToken)};
      var _state = ${initialStateJson};
      var _listeners = [];

      window.PrismState = {
        get: function(key) {
          if (!key) return Object.assign({}, _state);
          return _state[key];
        },
        set: function(patch) {
          if (patch && typeof patch === 'object') {
            Object.assign(_state, patch);
            _listeners.forEach(function(fn) { try { fn(_state); } catch(e){} });
            parent.postMessage({
              type: ${JSON.stringify(PRISM_CHANNELS.STATE_SYNC)},
              token: MOUNT_TOKEN,
              patch: patch
            }, '*');
          }
        },
        subscribe: function(fn) {
          if (typeof fn === 'function') {
            _listeners.push(fn);
            return function() {
              var idx = _listeners.indexOf(fn);
              if (idx >= 0) _listeners.splice(idx, 1);
            };
          }
          return function(){};
        }
      };

      window.zavorth = {
        send: function(prompt) {
          if (typeof prompt === 'string' && prompt.trim()) {
            parent.postMessage({
              type: ${JSON.stringify(PRISM_CHANNELS.INTENT)},
              token: MOUNT_TOKEN,
              prompt: prompt.trim().slice(0, 500)
            }, '*');
          }
        }
      };

      function notifyHeight() {
        var root = document.getElementById('prism-root') || document.body;
        var height = Math.ceil(root.offsetHeight || root.scrollHeight || 0);
        if (height > 0) {
          parent.postMessage({
            type: ${JSON.stringify(PRISM_CHANNELS.RESIZE)},
            token: MOUNT_TOKEN,
            height: height
          }, '*');
        }
      }

      window.addEventListener('message', function(event) {
        if (!event.data || typeof event.data !== 'object') return;
        if (event.data.type === ${JSON.stringify(PRISM_CHANNELS.THEME)} && event.data.token === MOUNT_TOKEN) {
          var dark = event.data.mode === 'dark';
          document.documentElement.classList.toggle('dark', dark);
          notifyHeight();
          return;
        }
        if (event.data.type !== ${JSON.stringify(PRISM_CHANNELS.SNAPSHOT_REQUEST)}) return;
        var reqId = event.data.id;

        function sendReply(dataUrl, error) {
          parent.postMessage({
            type: ${JSON.stringify(PRISM_CHANNELS.SNAPSHOT_REPLY)},
            id: reqId,
            dataUrl: dataUrl,
            error: error
          }, '*');
        }

        try {
          var primaryCanvas = document.querySelector('canvas');
          if (primaryCanvas && typeof primaryCanvas.toDataURL === 'function') {
            try {
              var canvasUrl = primaryCanvas.toDataURL('image/png');
              if (canvasUrl && canvasUrl.indexOf('data:image/png') === 0) {
                sendReply(canvasUrl);
                return;
              }
            } catch (canvasErr) {}
          }

          var root = document.getElementById('prism-root') || document.body;
          var rect = root.getBoundingClientRect();
          var w = Math.max(320, Math.ceil(rect.width || root.offsetWidth || 400));
          var h = Math.max(120, Math.ceil(rect.height || root.offsetHeight || 300));

          var offscreen = document.createElement('canvas');
          offscreen.width = w * 2;
          offscreen.height = h * 2;
          var ctx = offscreen.getContext('2d');
          if (!ctx) {
            sendReply(null, 'Canvas 2D context unavailable');
            return;
          }
          ctx.scale(2, 2);
          ctx.fillStyle = ${isDark ? "'#090a0f'" : "'#ffffff'"};
          ctx.fillRect(0, 0, w, h);

          var styles = document.querySelector('style') ? document.querySelector('style').innerHTML : '';
          var clone = root.cloneNode(true);
          var svgData = '<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + h + '">' +
            '<foreignObject width="100%" height="100%">' +
            '<div xmlns="http://www.w3.org/1999/xhtml" class="' + (document.documentElement.className || '') + '">' +
            '<style>' + styles + '</style>' +
            clone.outerHTML +
            '</div>' +
            '</foreignObject>' +
            '</svg>';

          var img = new Image();
          var svgBlob = new Blob([svgData], { type: 'image/svg+xml;charset=utf-8' });
          var blobUrl = URL.createObjectURL(svgBlob);

          img.onload = function() {
            try {
              ctx.drawImage(img, 0, 0);
              URL.revokeObjectURL(blobUrl);
              sendReply(offscreen.toDataURL('image/png'));
            } catch (err) {
              URL.revokeObjectURL(blobUrl);
              sendReply(offscreen.toDataURL('image/png'));
            }
          };

          img.onerror = function() {
            URL.revokeObjectURL(blobUrl);
            ctx.fillStyle = '#10b981';
            ctx.fillRect(16, 16, 8, h - 32);
            ctx.fillStyle = ${isDark ? "'#ffffff'" : "'#09090b'"};
            ctx.font = 'bold 16px sans-serif';
            ctx.fillText(${JSON.stringify(title)}, 36, 40);
            sendReply(offscreen.toDataURL('image/png'));
          };

          img.src = blobUrl;
        } catch (ex) {
          sendReply(null, ex && ex.message ? ex.message : String(ex));
        }
      });

      function attachResizeObserver() {
        notifyHeight();
        if (typeof ResizeObserver === 'function' && document.body) {
          new ResizeObserver(notifyHeight).observe(document.body);
        }
      }
      window.addEventListener('load', notifyHeight);
      window.addEventListener('resize', notifyHeight);
      if (document.body) {
        attachResizeObserver();
      } else {
        window.addEventListener('DOMContentLoaded', attachResizeObserver);
      }
    })();
  </script>
</head>
<body>
  <div id="prism-root">
    ${customContent}
  </div>
</body>
</html>`;
}

function readIsDocumentDark(): boolean {
  if (typeof document === 'undefined') return true;
  const mode = document.documentElement.getAttribute('data-zv-mode');
  if (mode === 'light') return false;
  if (mode === 'dark') return true;
  return !document.documentElement.classList.contains('light');
}

export interface DesktopPrismWidgetHostHandle {
  getIframe: () => HTMLIFrameElement | null;
}

export const DesktopPrismWidgetHost = React.forwardRef<
  DesktopPrismWidgetHostHandle,
  DesktopPrismWidgetHostProps
>(function DesktopPrismWidgetHost(
  {
    widgetId,
    spec: initialSpec,
    fullView = false,
    className = '',
    onIntent,
  },
  ref,
) {
  const mountToken = useId();
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const widgets = useStore($desktopWidgets);

  React.useImperativeHandle(
    ref,
    () => ({
      getIframe: () => iframeRef.current,
    }),
    [],
  );

  const [isDark, setIsDark] = useState<boolean>(() => readIsDocumentDark());

  useEffect(() => {
    if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return;
    const rootEl = document.documentElement;

    const syncThemeMode = () => {
      const nextDark = readIsDocumentDark();
      setIsDark(nextDark);
      try {
        iframeRef.current?.contentWindow?.postMessage(
          {
            type: PRISM_CHANNELS.THEME,
            token: mountToken,
            mode: nextDark ? 'dark' : 'light',
          },
          '*',
        );
      } catch {
        // Ignore cross-frame race prior to iframe mount
      }
    };

    const observer = new MutationObserver(syncThemeMode);
    observer.observe(rootEl, {
      attributes: true,
      attributeFilter: ['data-zv-mode', 'class'],
    });

    return () => observer.disconnect();
  }, [mountToken]);

  const resolvedWidget: DesktopWidgetSpec = useMemo(() => {
    if (widgetId && widgets[widgetId]) {
      return widgets[widgetId]!;
    }
    if (initialSpec) {
      return initialSpec;
    }
    return {
      id: widgetId || 'widget_generic',
      title: 'Interactive Widget',
      size: fullView ? 'full' : 'inline',
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
  }, [widgetId, widgets, initialSpec, fullView]);

  const [frameHeight, setFrameHeight] = useState<number | null>(null);

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (!event.data || typeof event.data !== 'object') return;
      const data = event.data as {
        type?: string;
        token?: string;
        height?: number;
        patch?: Record<string, unknown>;
        prompt?: string;
      };

      if (data.token !== mountToken) return;

      if (data.type === PRISM_CHANNELS.RESIZE && typeof data.height === 'number') {
        if (!fullView) {
          const clamped = Math.max(48, Math.min(860, Math.ceil(data.height + 2)));
          setFrameHeight((prev) => (prev !== null && Math.abs(prev - clamped) < 2 ? prev : clamped));
        }
      } else if (data.type === PRISM_CHANNELS.STATE_SYNC && data.patch && resolvedWidget.id) {
        setDesktopWidgetState(resolvedWidget.id, data.patch);
      } else if (data.type === PRISM_CHANNELS.INTENT && typeof data.prompt === 'string') {
        if (onIntent) {
          onIntent(data.prompt);
        } else {
          window.dispatchEvent(new CustomEvent('zavorth:composer:prompt', { detail: data.prompt }));
        }
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [mountToken, fullView, resolvedWidget.id, onIntent]);

  const srcDoc = useMemo(
    () => buildSandboxHtml(resolvedWidget, mountToken, fullView, isDark),
    [resolvedWidget, mountToken, fullView, isDark],
  );

  return (
    <div
      className={
        fullView
          ? 'relative h-full w-full overflow-hidden bg-transparent'
          : `relative w-full overflow-hidden bg-transparent transition-[height] duration-150 ease-out ${className}`
      }
      style={{
        height: fullView ? '100%' : frameHeight !== null ? `${frameHeight}px` : '176px',
      }}
      data-testid="prism-widget-host"
      data-theme-mode={isDark ? 'dark' : 'light'}
    >
      <iframe
        ref={iframeRef}
        aria-label={resolvedWidget.title}
        className={`h-full w-full border-0 bg-transparent block overflow-hidden ${
          isDark ? '[color-scheme:dark]' : '[color-scheme:light]'
        }`}
        referrerPolicy="no-referrer"
        sandbox="allow-scripts allow-forms allow-popups"
        scrolling="no"
        srcDoc={srcDoc}
        title={resolvedWidget.title}
      />
    </div>
  );
});
