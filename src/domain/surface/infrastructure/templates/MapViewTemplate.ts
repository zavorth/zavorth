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
import { logger } from '../../../../logger.js';

export const mapMarkerSchema = z.object({
  lat: z.number(),
  lng: z.number(),
  title: z.string().trim().min(1, "Marker title is required"),
  description: z.string().optional(),
  color: z.string().optional(),
});

export const mapViewPropsSchema = z.object({
  center: z.object({ lat: z.number(), lng: z.number() }).optional(),
  zoom: z.number().optional().default(12),
  markers: z.array(mapMarkerSchema).default([]),
  route: z.array(z.object({ lat: z.number(), lng: z.number() })).optional(),
  height: z.number().optional().default(340),
  provider: z.enum(['osm', 'vector']).optional().default('osm'),
});

export type MapViewProps = z.infer<typeof mapViewPropsSchema>;

export class MapViewTemplate implements PrismTemplateDescriptor<MapViewProps> {
  public readonly id = 'map-view';
  public readonly name = 'Map View';
  public readonly description =
    'Renders geospatial maps with markers, popups, and route polylines using OpenStreetMap or vector fallback.';
  public readonly category = 'geo' as const;
  public readonly schema = mapViewPropsSchema;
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
    '{ center?: { lat: number, lng: number }, zoom?: number, markers: Array<{ lat: number, lng: number, title: string, description?: string }>, route?: Array<{ lat: number, lng: number }> }';

  public expand(input: {
    readonly title: string;
    readonly size?: PrismWidgetSize;
    readonly props: MapViewProps;
  }): PrismTemplateExpansionResult {
    const validated = this.schema.parse(input.props);
    const size = input.size ?? this.defaultSize;
    const initialHeight = resolveSizeHeight(size, 380);
    const mapHeight = validated.height ?? 320;

    // Determine center
    let centerLat = 0;
    let centerLng = 0;
    if (validated.center) {
      centerLat = validated.center.lat;
      centerLng = validated.center.lng;
    } else if (validated.markers.length > 0) {
      centerLat = validated.markers[0].lat;
      centerLng = validated.markers[0].lng;
    } else if (validated.route && validated.route.length > 0) {
      centerLat = validated.route[0].lat;
      centerLng = validated.route[0].lng;
    }

    const html = `
      <div class="prism-container prism-map-container">
        <div class="prism-header">
          <div class="prism-title">${escapeHtml(input.title || 'Geospatial Map')}</div>
          <span class="prism-badge prism-badge-info">${validated.markers.length} markers</span>
        </div>
        <div class="prism-map-wrap" style="height:${mapHeight}px;">
          <div id="mapContainer" class="prism-map-viewport"></div>
          <canvas id="vectorMapFallback" class="prism-vector-fallback" style="display:none;"></canvas>
        </div>
        <div class="prism-map-footer">
          <span class="prism-subtitle">Lat: ${centerLat.toFixed(4)}, Lng: ${centerLng.toFixed(4)} | Zoom: ${validated.zoom}</span>
        </div>
      </div>
    `.trim();

    const css = `
      ${getBasePrismStyles()}

      .prism-map-container {
        padding: 14px;
        gap: 10px;
      }

      .prism-map-wrap {
        position: relative;
        width: 100%;
        border-radius: 6px;
        overflow: hidden;
        border: 1px solid var(--prism-border);
      }

      .prism-map-viewport {
        width: 100%;
        height: 100%;
        background: #1b232f;
      }

      .prism-vector-fallback {
        width: 100%;
        height: 100%;
        display: block;
      }

      .prism-map-footer {
        display: flex;
        justify-content: space-between;
        align-items: center;
        padding-top: 2px;
      }

      .leaflet-popup-content-wrapper {
        background: rgba(22, 29, 39, 0.95);
        color: #f0f6fc;
        border: 1px solid rgba(255, 255, 255, 0.15);
        border-radius: 6px;
      }
    `.trim();

    const config = {
      centerLat,
      centerLng,
      zoom: validated.zoom ?? 12,
      markers: validated.markers,
      route: validated.route ?? [],
    };

    const jsFunctions = `
      function initPrismMap(config) {
        const container = document.getElementById('mapContainer');
        const fallback = document.getElementById('vectorMapFallback');

        if (typeof L !== 'undefined' && container) {
          try {
            const map = L.map(container).setView([config.centerLat, config.centerLng], config.zoom);
            L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
              maxZoom: 19,
              attribution: '&copy; OpenStreetMap'
            }).addTo(map);

            config.markers.forEach(m => {
              const marker = L.marker([m.lat, m.lng]).addTo(map);
              if (m.title || m.description) {
                marker.bindPopup('<b>' + m.title + '</b>' + (m.description ? '<br>' + m.description : ''));
              }
            });

            if (config.route && config.route.length > 1) {
              const latlngs = config.route.map(p => [p.lat, p.lng]);
              L.polyline(latlngs, { color: '#388bfd', weight: 4 }).addTo(map);
            }
            return;
          } catch (e) {
            logger.warn('[PrismMap] Leaflet init error, using vector fallback', e);
          }
        }

        // Vector Canvas Fallback (offline / local-first)
        if (container) container.style.display = 'none';
        if (fallback) {
          fallback.style.display = 'block';
          const ctx = fallback.getContext('2d');
          const dpr = window.devicePixelRatio || 1;
          const rect = fallback.getBoundingClientRect();
          fallback.width = rect.width * dpr;
          fallback.height = rect.height * dpr;
          ctx.scale(dpr, dpr);

          const w = rect.width;
          const h = rect.height;

          // Draw radar / grid styling
          ctx.fillStyle = '#0f141c';
          ctx.fillRect(0, 0, w, h);

          ctx.strokeStyle = 'rgba(56, 139, 253, 0.15)';
          ctx.lineWidth = 1;
          const step = 40;
          for (let x = 0; x < w; x += step) {
            ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
          }
          for (let y = 0; y < h; y += step) {
            ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
          }

          // Center crosshair
          ctx.strokeStyle = 'rgba(56, 139, 253, 0.4)';
          ctx.beginPath(); ctx.moveTo(w / 2, 0); ctx.lineTo(w / 2, h); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(0, h / 2); ctx.lineTo(w, h / 2); ctx.stroke();

          // Markers
          config.markers.forEach((m, idx) => {
            const mx = w / 2 + (m.lng - config.centerLng) * (w / 0.1);
            const my = h / 2 - (m.lat - config.centerLat) * (h / 0.1);
            const px = Math.max(20, Math.min(w - 20, mx));
            const py = Math.max(20, Math.min(h - 20, my));

            ctx.fillStyle = m.color || '#f85149';
            ctx.beginPath();
            ctx.arc(px, py, 6, 0, Math.PI * 2);
            ctx.fill();

            ctx.fillStyle = '#ffffff';
            ctx.font = '11px sans-serif';
            ctx.fillText(m.title, px + 8, py + 4);
          });
        }
      }
    `.trim();

    const jsExpressions = [
      `initPrismMap(${safeJsonScript(config)});`,
    ];

    const externalScripts = [
      'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js',
    ];

    return {
      templateId: this.id,
      title: input.title || 'Map',
      size,
      html,
      css,
      jsFunctions,
      jsExpressions,
      externalScripts,
      initialHeight,
    };
  }

  public degradeToText(props: MapViewProps, title?: string): string {
    const validated = this.schema.parse(props);
    const header = `[MAP] ${title || 'Geospatial Map'}`;
    const markerLines = validated.markers.map((m) => {
      const desc = m.description ? ` - ${m.description}` : '';
      return `  - Pin: ${m.title} (${m.lat.toFixed(4)}, ${m.lng.toFixed(4)})${desc}`;
    });
    return `${header}\n${markerLines.join('\n') || '  (No markers defined)'}`;
  }
}
