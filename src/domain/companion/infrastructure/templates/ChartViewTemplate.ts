import { z } from 'zod';
import type {
  PrismTemplateDescriptor,
  PrismTemplateExpansionResult,
  PrismWidgetSize,
} from '../../contracts/IPrismTemplateRepository.js';
import { escapeHtml, getBasePrismStyles, resolveSizeHeight, safeJsonScript } from '../templates/templateUtils.js';

const chartViewSchema = z.object({
  type: z.enum(['bar', 'line', 'area', 'doughnut', 'pie']),
  labels: z.array(z.string().min(1)).min(1),
  datasets: z.array(z.object({
    label: z.string().min(1),
    data: z.array(z.number()).min(1),
  })).min(1),
  horizontal: z.boolean().optional(),
});

type ChartViewProps = z.infer<typeof chartViewSchema>;

function renderHtml(title: string, props: ChartViewProps, size: PrismWidgetSize): string {
  const labels = props.labels;
  const datasets = props.datasets.map((d) => ({
    label: d.label,
    data: d.data,
  }));
  const isPie = props.type === 'doughnut' || props.type === 'pie';
  const chartType = props.type === 'area' ? 'line' : props.type;
  const fill = props.type === 'area';

  return `
  <style>
    ${getBasePrismStyles()}
    .chart-wrapper { position: relative; width: 100%; height: calc(100% - 40px); min-height: 200px; }
    .chart-legend { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 10px; padding: 0; list-style: none; }
    .chart-legend li { display: flex; align-items: center; gap: 6px; font-size: 11px; color: var(--text-secondary); }
    .chart-legend .dot { width: 10px; height: 10px; border-radius: 50%; }
  </style>
  <div class="prism-container">
    <div class="prism-header">${escapeHtml(title)}</div>
    <div class="chart-wrapper"><canvas id="prismChart"></canvas></div>
    <ul class="chart-legend" id="prismLegend"></ul>
  </div>
  <script>
  (function() {
    var labels = ${safeJsonScript(labels)};
    var datasets = ${safeJsonScript(datasets)};
    var type = ${JSON.stringify(chartType)};
    var isPie = ${JSON.stringify(isPie)};
    var fill = ${JSON.stringify(fill)};
    var canvas = document.getElementById('prismChart');
    var legend = document.getElementById('prismLegend');
    var colors = ['#58a6ff','#3fb950','#d29922','#f85149','#bc8cff','#39c5cf'];
    var ctx = canvas.getContext('2d');
    var dpr = window.devicePixelRatio || 1;
    var rect = canvas.parentElement.getBoundingClientRect();
    canvas.width = rect.width * dpr; canvas.height = rect.height * dpr;
    canvas.style.width = rect.width + 'px'; canvas.style.height = rect.height + 'px';
    ctx.scale(dpr, dpr);
    var W = rect.width, H = rect.height;
    var allValues = [];
    datasets.forEach(function(ds) { ds.data.forEach(function(v) { allValues.push(v); }); });
    var maxVal = Math.max.apply(null, allValues) || 1;
    var minVal = Math.min.apply(null, allValues.concat([0]));
    var range = maxVal - minVal || 1;
    var pad = { top: 10, right: 10, bottom: 24, left: 40 };
    var cw = W - pad.left - pad.right;
    var ch = H - pad.top - pad.bottom;
    if (isPie) {
      var total = allValues.reduce(function(a,b){ return a+b; }, 0) || 1;
      var cx = W/2, cy = H/2, r = Math.min(W,H)/2 - 20;
      var startAngle = -Math.PI/2;
      var dataIdx = 0;
      datasets.forEach(function(ds) {
        ds.data.forEach(function(v, li) {
          var sliceAngle = (v/total) * Math.PI * 2;
          ctx.beginPath();
          ctx.arc(cx, cy, r, startAngle, startAngle + sliceAngle);
          ctx.closePath();
          ctx.fillStyle = colors[dataIdx % colors.length];
          ctx.fill();
          if (type === 'doughnut') {
            ctx.globalCompositeOperation = 'destination-out';
            ctx.beginPath(); ctx.arc(cx, cy, r*0.55, 0, Math.PI*2); ctx.fill();
            ctx.globalCompositeOperation = 'source-over';
          }
          startAngle += sliceAngle;
          dataIdx++;
          if (legend) {
            var li = document.createElement('li');
            var dot = document.createElement('span');
            dot.className = 'dot';
            dot.style.background = colors[(dataIdx-1)%colors.length];
            li.appendChild(dot);
            li.appendChild(document.createTextNode(labels[li%labels.length]+' ('+v+')'));
            legend.appendChild(li);
          }
        });
      });
    } else {
      var barWidth = cw / labels.length * (datasets.length > 1 ? 0.7 / datasets.length : 0.6);
      var groupGap = cw / labels.length;
      datasets.forEach(function(ds, di) {
        ctx.fillStyle = colors[di % colors.length];
        ctx.strokeStyle = colors[di % colors.length];
        ctx.lineWidth = 2;
        if (type === 'bar') {
          ds.data.forEach(function(v, li) {
            var barH = (v - minVal) / range * ch;
            var x = pad.left + li * groupGap + di * barWidth;
            var y = pad.top + ch - barH;
            ctx.fillRect(x, y, barWidth - 2, barH);
          });
        } else {
          ctx.beginPath();
          ds.data.forEach(function(v, li) {
            var x = pad.left + (li + 0.5) * groupGap;
            var y = pad.top + ch - ((v - minVal) / range * ch);
            if (li === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
          });
          ctx.stroke();
          if (fill) {
            ctx.lineTo(pad.left + ds.data.length * groupGap, pad.top + ch);
            ctx.lineTo(pad.left, pad.top + ch);
            ctx.closePath();
            ctx.globalAlpha = 0.15;
            ctx.fill();
            ctx.globalAlpha = 1;
          }
        }
      });
      ctx.strokeStyle = 'rgba(139,148,158,0.2)';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(pad.left, pad.top + ch); ctx.lineTo(pad.left + cw, pad.top + ch); ctx.stroke();
      labels.forEach(function(l, li) {
        var x = pad.left + (li + 0.5) * groupGap;
        ctx.fillStyle = '#8b949e';
        ctx.font = '10px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(l, x, H - 8);
      });
    }
    if (legend && !isPie) {
      datasets.forEach(function(ds, di) {
        var li = document.createElement('li');
        var dot = document.createElement('span');
        dot.className = 'dot';
        dot.style.background = colors[di%colors.length];
        li.appendChild(dot);
        li.appendChild(document.createTextNode(ds.label));
        legend.appendChild(li);
      });
    }
  })();
  </script>`;
}

function degrade(props: ChartViewProps, title?: string): string {
  const header = title ? `[${title}]` : '';
  const rows = props.labels.map((label, li) => {
    const values = props.datasets.map((ds) => `${ds.label}: ${ds.data[li] ?? 'n/a'}`).join(' | ');
    return `  ${label}: ${values}`;
  });
  return `${header}\n${rows.join('\n')}`;
}

export const ChartViewTemplate: PrismTemplateDescriptor<ChartViewProps> = {
  id: 'chart-view',
  name: 'Chart View',
  description: 'Renders bar, line, area, doughnut or pie charts using native Canvas 2D — no external chart library needed.',
  category: 'visualization',
  schema: chartViewSchema as z.ZodType<ChartViewProps>,
  supportedChannels: ['web', 'desktop', 'cli', 'telegram', 'discord', 'whatsapp'],
  defaultSize: 'expanded',
  promptSignature: 'chart-view: { type: "bar"|"line"|"area"|"doughnut"|"pie", labels: [string], datasets: [{ label, data: [number] }], horizontal?: boolean }',
  expand(input) {
    const parsed = chartViewSchema.safeParse(input.props);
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
    const parsed = chartViewSchema.safeParse(props);
    if (!parsed.success) return title ?? '[chart-view]';
    return degrade(parsed.data, title);
  },
};
