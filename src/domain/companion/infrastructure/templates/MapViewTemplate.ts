import { z } from 'zod';
import type {
  PrismTemplateDescriptor,
  PrismTemplateExpansionResult,
  PrismWidgetSize,
} from '../../contracts/IPrismTemplateRepository.js';
import { escapeHtml, getBasePrismStyles, resolveSizeHeight, safeJsonScript } from './templateUtils.js';

const mapPinSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  label: z.string().min(1),
  popupText: z.string().optional(),
});

const mapViewSchema = z.object({
  center: z.object({ lat: z.number(), lng: z.number() }).optional(),
  zoom: z.number().int().min(1).max(18).optional().default(10),
  pins: z.array(mapPinSchema).optional().default([]),
  route: z.array(z.object({ lat: z.number(), lng: z.number() })).optional(),
});

type MapViewProps = z.infer<typeof mapViewSchema>;

function renderHtml(title: string, props: MapViewProps, size: PrismWidgetSize): string {
  const center = props.center ?? (props.pins.length > 0 ? { lat: props.pins[0].lat, lng: props.pins[0].lng } : { lat: 0, lng: 0 });
  const zoom = props.zoom ?? 10;
  const pinsData = safeJsonScript(props.pins);
  const routeData = safeJsonScript(props.route ?? []);

  return `
  <style>
    ${getBasePrismStyles()}
    .map-wrapper { position: relative; width: 100%; height: calc(100% - 40px); min-height: 260px; border-radius: 8px; overflow: hidden; background: #1a1a2e; }
    #mapCanvas { width: 100%; height: 100%; }
    .map-pin { position: absolute; transform: translate(-50%, -100%); cursor: pointer; }
    .map-pin-inner { width: 10px; height: 10px; border-radius: 50%; background: var(--danger); border: 2px solid white; box-shadow: 0 0 6px rgba(0,0,0,0.4); }
    .map-pin-label { position: absolute; bottom: 14px; left: 50%; transform: translateX(-50%); white-space: nowrap; font-size: 10px; color: var(--text-primary); background: rgba(0,0,0,0.6); padding: 2px 6px; border-radius: 4px; }
    .map-route { position: absolute; inset: 0; pointer-events: none; }
  </style>
  <div class="prism-container">
    <div class="prism-header">${escapeHtml(title)}</div>
    <div class="map-wrapper">
      <canvas id="mapCanvas"></canvas>
      <svg class="map-route" id="mapRoute"></svg>
      <div id="mapPins"></div>
    </div>
  </div>
  <script>
  (function() {
    var center = ${JSON.stringify(center)};
    var zoom = ${zoom};
    var pins = ${pinsData};
    var route = ${routeData};
    var canvas = document.getElementById('mapCanvas');
    var ctx = canvas.getContext('2d');
    var dpr = window.devicePixelRatio || 1;
    var rect = canvas.parentElement.getBoundingClientRect();
    canvas.width = rect.width * dpr; canvas.height = rect.height * dpr;
    ctx.scale(dpr, dpr);
    var W = rect.width, H = rect.height;
    ctx.fillStyle = '#1a1a2e'; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(88,166,255,0.06)'; ctx.lineWidth = 1;
    for (var x = 0; x < W; x += 40) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
    for (var y = 0; y < H; y += 40) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
    var latSpan = 180 / Math.pow(2, zoom - 1);
    var lngSpan = 360 / Math.pow(2, zoom - 1);
    function toXY(lat, lng) {
      var px = ((lng - (center.lng - lngSpan / 2)) / lngSpan) * W;
      var py = H - ((lat - (center.lat - latSpan / 2)) / latSpan) * H;
      return { x: px, y: py };
    }
    if (route.length > 1) {
      ctx.strokeStyle = '#58a6ff'; ctx.lineWidth = 2; ctx.setLineDash([6, 3]);
      ctx.beginPath();
      route.forEach(function(p, i) { var xy = toXY(p.lat, p.lng); if (i === 0) ctx.moveTo(xy.x, xy.y); else ctx.lineTo(xy.x, xy.y); });
      ctx.stroke(); ctx.setLineDash([]);
    }
    var pinsDiv = document.getElementById('mapPins');
    pins.forEach(function(pin) {
      var xy = toXY(pin.lat, pin.lng);
      if (xy.x < -20 || xy.x > W + 20 || xy.y < -20 || xy.y > H + 20) return;
      var el = document.createElement('div');
      el.className = 'map-pin';
      el.style.left = xy.x + 'px'; el.style.top = xy.y + 'px';
      var pinInner = document.createElement('div');
      pinInner.className = 'map-pin-inner';
      var pinLabel = document.createElement('div');
      pinLabel.className = 'map-pin-label';
      pinLabel.textContent = pin.label;
      el.appendChild(pinInner);
      el.appendChild(pinLabel);
      pinsDiv.appendChild(el);
    });
    if (!pins.length && !route.length) {
      ctx.fillStyle = '#8b949e'; ctx.font = '12px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('No location data available', W/2, H/2);
    }
  })();
  </script>`;
}

function degrade(props: MapViewProps, title?: string): string {
  const header = title ? `[${title}]` : '';
  const pins = props.pins.map((p) => `  ${p.label}: (${p.lat.toFixed(4)}, ${p.lng.toFixed(4)})`).join('\n');
  const route = props.route ? `Route: ${props.route.length} waypoints` : '';
  return `${header}\n${pins || '  No pins'}\n${route}`;
}

export const MapViewTemplate: PrismTemplateDescriptor<MapViewProps> = {
  id: 'map-view',
  name: 'Map View',
  description: 'Geographic map with pins, labels and optional route line. Renders offline with Canvas 2D fallback.',
  category: 'geo',
  schema: mapViewSchema as z.ZodType<MapViewProps>,
  supportedChannels: ['web', 'desktop', 'cli', 'telegram', 'discord', 'whatsapp'],
  defaultSize: 'expanded',
  promptSignature: 'map-view: { center?: { lat, lng }, zoom?: number, pins?: [{ lat, lng, label, popupText? }], route?: [{ lat, lng }] }',
  expand(input) {
    const parsed = mapViewSchema.safeParse(input.props);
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
    const parsed = mapViewSchema.safeParse(props);
    if (!parsed.success) return title ?? '[map-view]';
    return degrade(parsed.data, title);
  },
};
