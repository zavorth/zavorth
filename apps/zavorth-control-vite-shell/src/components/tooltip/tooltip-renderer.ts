/**
 * Floating tooltip renderer (OpenClaw tooltip.ts pattern).
 *
 * A single singleton bubble follows keyboard focus and pointer hover over
 * any `[data-tooltip], [title], [aria-label]` host inside the observed root.
 * Positioned above the host by default, flipping below near the top edge and
 * clamping horizontally to the viewport. Reduced motion disables movement
 * transitions; touch-only devices never show hover tooltips.
 */

import { hasNativeTitleHover, resolveTooltipText } from './tooltip-resolver';

export type TooltipHost = Element;

export interface TooltipRendererOptions {
  translate: (value: string) => string;
}

const BUBBLE_ID = 'zv-tooltip-bubble';
const SHOW_DELAY_MS = 350;
const HIDE_DELAY_MS = 80;
const EDGE_MARGIN = 8;

const clamp = (value: number, min: number, max: number): number => Math.min(Math.max(value, min), max);

const BUBBLE_STYLES = `
  #${BUBBLE_ID} {
    position: fixed;
    top: 0;
    left: 0;
    z-index: 4000;
    max-width: 260px;
    padding: 6px 10px;
    border: 1px solid color-mix(in srgb, var(--b-glass-border, rgba(255,255,255,.09)) 72%, transparent);
    border-radius: 10px;
    background: color-mix(in srgb, var(--b-void-elevated, #0c1012) 94%, transparent);
    color: var(--b-signal-strong, #f5f7f6);
    font-family: var(--b-font-body, system-ui, sans-serif);
    font-size: 0.72rem;
    font-weight: 650;
    line-height: 1.4;
    white-space: nowrap;
    pointer-events: none;
    opacity: 0;
    transition: opacity 130ms ease, translate 130ms ease;
  }
  #${BUBBLE_ID}.zv-tooltip-visible { opacity: 1; }
  @media (prefers-reduced-motion: reduce) {
    #${BUBBLE_ID} { transition: opacity 130ms ease; }
  }
`;

export function createTooltipRenderer(root: ParentNode, options: TooltipRendererOptions) {
  let bubble: HTMLElement | null = null;
  let activeHost: TooltipHost | null = null;
  let showTimer = 0;
  let hideTimer = 0;

  function ensureBubble(): HTMLElement {
    if (bubble && bubble.isConnected) return bubble;
    bubble = document.createElement('div');
    bubble.id = BUBBLE_ID;
    bubble.setAttribute('role', 'tooltip');
    bubble.setAttribute('aria-hidden', 'true');
    const style = document.createElement('style');
    style.textContent = BUBBLE_STYLES;
    document.head.appendChild(style);
    document.body.appendChild(bubble);
    return bubble;
  }

  function clearTimers(): void {
    window.clearTimeout(showTimer);
    window.clearTimeout(hideTimer);
    showTimer = 0;
    hideTimer = 0;
  }

  function hide(): void {
    clearTimers();
    if (bubble) bubble.classList.remove('zv-tooltip-visible');
    activeHost = null;
  }

  function show(host: TooltipHost): void {
    clearTimers();
    showTimer = window.setTimeout(() => {
      const text = resolveTooltipText(host, options.translate);
      if (!text) return;
      const node = ensureBubble();
      node.textContent = text;
      node.classList.add('zv-tooltip-visible');

      const bounds = host.getBoundingClientRect();
      const bubbleBounds = node.getBoundingClientRect();
      let top = bounds.top - bubbleBounds.height - 8;
      if (top < EDGE_MARGIN) top = bounds.bottom + 8;
      let left = bounds.left + bounds.width / 2 - bubbleBounds.width / 2;
      left = clamp(left, EDGE_MARGIN, window.innerWidth - bubbleBounds.width - EDGE_MARGIN);

      node.style.translate = `${Math.round(left)}px ${Math.round(top)}px`;
      activeHost = host;
    }, SHOW_DELAY_MS);
  }

  function handlePointerOver(event: Event): void {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;
    const host = target.closest<TooltipHost>('[data-tooltip], [title], [aria-label]');
    if (!host || host === activeHost) return;
    if (hasNativeTitleHover(host)) host.removeAttribute('title');
    show(host);
  }

  function handleFocusIn(event: FocusEvent): void {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;
    const host = target.closest<TooltipHost>('[data-tooltip], [title], [aria-label]');
    if (host && host !== activeHost) show(host);
  }

  function handlePointerOut(event: Event): void {
    const target = event.target instanceof Element ? event.target : null;
    if (!target || !activeHost) return;
    if (!target.contains(activeHost) && !activeHost.contains(target)) return;
    clearTimers();
    hideTimer = window.setTimeout(hide, HIDE_DELAY_MS);
  }

  function handleFocusOut(event: FocusEvent): void {
    const target = event.target instanceof Element ? event.target : null;
    if (!target || !activeHost) return;
    if (!target.contains(activeHost) && !activeHost.contains(target)) return;
    hide();
  }

  function handleScroll(): void {
    if (activeHost) hide();
  }

  root.addEventListener('pointerover', handlePointerOver as EventListener);
  root.addEventListener('pointerout', handlePointerOut as EventListener);
  root.addEventListener('focusin', handleFocusIn as EventListener);
  root.addEventListener('focusout', handleFocusOut as EventListener);
  window.addEventListener('scroll', handleScroll, { passive: true });
  window.addEventListener('resize', handleScroll, { passive: true });

  return () => {
    clearTimers();
    root.removeEventListener('pointerover', handlePointerOver as EventListener);
    root.removeEventListener('pointerout', handlePointerOut as EventListener);
    root.removeEventListener('focusin', handleFocusIn as EventListener);
    root.removeEventListener('focusout', handleFocusOut as EventListener);
    window.removeEventListener('scroll', handleScroll);
    window.removeEventListener('resize', handleScroll);
    if (bubble) {
      bubble.remove();
      bubble = null;
    }
    activeHost = null;
  };
}
