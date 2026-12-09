import { useEffect } from 'react';

export type DynamicFaviconState = 'idle' | 'thinking' | 'approval' | 'ready';

const STATE_BADGE_COLORS: Readonly<Record<Exclude<DynamicFaviconState, 'idle'>, string>> = {
  thinking: '#38bdf8',
  approval: '#f59e0b',
  ready: '#10b981',
};

/**
 * Builds a PNG data URL on an offscreen 64x64 canvas of the official pixel-art
 * Zavorth mascot with an optional status badge dot for the browser/window tab icon.
 */
export function buildDynamicFaviconDataUrl(state: DynamicFaviconState): string {
  if (typeof document === 'undefined') return '';
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const scale = 64 / 512;
  const fillRect = (x: number, y: number, w: number, h: number, color: string): void => {
    ctx.fillStyle = color;
    ctx.fillRect(x * scale, y * scale, w * scale, h * scale);
  };

  fillRect(192, 96, 128, 32, '#2A9D5C');
  fillRect(128, 128, 256, 32, '#2A9D5C');
  fillRect(96, 160, 320, 192, '#2A9D5C');
  fillRect(64, 224, 384, 64, '#2A9D5C');
  fillRect(160, 352, 64, 64, '#2A9D5C');
  fillRect(288, 352, 64, 64, '#2A9D5C');
  fillRect(160, 192, 48, 64, '#18221D');
  fillRect(304, 192, 48, 64, '#18221D');

  const badgeColor = state === 'idle' ? null : STATE_BADGE_COLORS[state];
  if (badgeColor) {
    ctx.beginPath();
    ctx.arc(430 * scale, 86 * scale, 66 * scale, 0, Math.PI * 2);
    ctx.fillStyle = '#09090b';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(430 * scale, 86 * scale, 50 * scale, 0, Math.PI * 2);
    ctx.fillStyle = badgeColor;
    ctx.fill();
  }

  return canvas.toDataURL('image/png');
}

/** Updates the active document favicon to reflect Zavorth's live execution state. */
export function applyDynamicFavicon(state: DynamicFaviconState): void {
  if (typeof document === 'undefined') return;
  const href = buildDynamicFaviconDataUrl(state);
  let link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
  if (!link) {
    link = document.createElement('link');
    link.rel = 'icon';
    link.type = 'image/png';
    document.head.appendChild(link);
  }
  link.dataset.faviconState = state;
  if (href) {
    link.href = href;
  }
}

/** React hook keeping the document favicon synced with agent run/approval state. */
export function useDynamicFavicon(state: DynamicFaviconState): void {
  useEffect(() => {
    applyDynamicFavicon(state);
  }, [state]);
}
