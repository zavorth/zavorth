import { escapeHtml, sanitizeRenderedHtml } from '../../html-utils.js';
import type { I18nPort } from '../../shell/ports.js';
import { createZoomController, transformToCss, type ZoomBounds } from './zoom-controller.port.js';

export interface ImageLightboxOptions {
  readonly imageUrl: string;
  readonly alt?: string;
  readonly i18n: I18nPort;
  readonly bounds?: ZoomBounds;
}

const ELEMENT_TAG = 'zv-image-lightbox';

/**
 * Image lightbox with cursor-anchored wheel zoom, drag pan, double-click
 * toggle and Esc close. Dependency-free (the OpenClaw panzoom usage
 * isolated behind ZoomControllerPort semantics, implemented natively).
 */
class ZavorthImageLightboxElement extends HTMLElement {
  private options: ImageLightboxOptions | null = null;
  private readonly zoom = createZoomController();
  private stage: HTMLElement | null = null;
  private image: HTMLImageElement | null = null;
  private dragging = false;
  private lastX = 0;
  private lastY = 0;
  private unsubscribe: (() => void) | null = null;

  public configure(options: ImageLightboxOptions): void {
    this.options = options;
    this.mount();
  }

  public close(): void {
    try {
      this.unsubscribe?.();
    } catch {
      // Ignore teardown errors.
    }
    this.remove();
  }

  private mount(): void {
    if (!this.options || this.stage) return;
    const closeLabel = this.options.i18n.translate('lightbox.close', 'Close');
    this.innerHTML = sanitizeRenderedHtml(
      `<div class="zv-lightbox" role="dialog" aria-modal="true" aria-label="${escapeHtml(closeLabel)}">
        <div class="zv-lightbox__stage" data-zv-lightbox-stage>
          <img data-zv-lightbox-image src="" alt="${escapeHtml(this.options.alt ?? '')}" draggable="false" />
        </div>
        <button type="button" data-zv-lightbox-close>${escapeHtml(closeLabel)}</button>
      </div>`,
      { allowTrustedUi: true },
    );
    this.stage = this.querySelector('[data-zv-lightbox-stage]');
    this.image = this.querySelector('[data-zv-lightbox-image]');
    if (this.image && this.options.imageUrl.startsWith('blob:')) this.image.src = this.options.imageUrl;
    this.querySelector('[data-zv-lightbox-close]')?.addEventListener('click', () => this.close());
    this.stage?.addEventListener('wheel', (event) => this.onWheel(event), { passive: false });
    this.stage?.addEventListener('pointerdown', (event) => this.onPointerDown(event));
    window.addEventListener('pointermove', (event) => this.onPointerMove(event));
    window.addEventListener('pointerup', () => this.onPointerUp());
    this.stage?.addEventListener('dblclick', (event) => this.onDoubleClick(event));
    this.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') this.close();
    });
    this.unsubscribe = this.zoom.subscribe(() => this.paint());
    this.paint();
  }

  private paint(): void {
    if (this.image) this.image.style.transform = transformToCss(this.zoom.read());
  }

  private stagePoint(event: MouseEvent): { x: number; y: number } {
    const rect = this.stage?.getBoundingClientRect();
    return { x: event.clientX - (rect?.left ?? 0), y: event.clientY - (rect?.top ?? 0) };
  }

  private onWheel(event: WheelEvent): void {
    event.preventDefault();
    const point = this.stagePoint(event);
    this.zoom.zoomAt(event.deltaY < 0 ? 1.2 : 1 / 1.2, point.x, point.y);
  }

  private onPointerDown(event: PointerEvent): void {
    if (this.zoom.read().scale <= 1) return;
    this.dragging = true;
    this.lastX = event.clientX;
    this.lastY = event.clientY;
  }

  private onPointerMove(event: PointerEvent): void {
    if (!this.dragging) return;
    this.zoom.panBy(event.clientX - this.lastX, event.clientY - this.lastY);
    this.lastX = event.clientX;
    this.lastY = event.clientY;
  }

  private onPointerUp(): void {
    this.dragging = false;
  }

  private onDoubleClick(event: MouseEvent): void {
    const current = this.zoom.read().scale;
    if (current > 1) {
      this.zoom.reset();
      return;
    }
    const point = this.stagePoint(event);
    this.zoom.zoomAt(2.5, point.x, point.y);
  }
}

export function defineZavorthImageLightbox(): void {
  if (typeof customElements !== 'undefined' && !customElements.get(ELEMENT_TAG)) {
    customElements.define(ELEMENT_TAG, ZavorthImageLightboxElement);
  }
}

export function openImageLightbox(host: HTMLElement, options: ImageLightboxOptions): ZavorthImageLightboxElement {
  defineZavorthImageLightbox();
  const node = document.createElement(ELEMENT_TAG) as ZavorthImageLightboxElement;
  host.appendChild(node);
  node.configure(options);
  const focusable = node.querySelector('button');
  focusable?.focus();
  return node;
}
