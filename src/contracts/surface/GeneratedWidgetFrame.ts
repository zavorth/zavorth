/**
 * Generated widget frame â€” pure builder for the sandboxed document that
 * paints a generated surface.
 *
 * This module is deliberately dependency-free (strings only) so the engine,
 * the gateway, and the browser can all share the exact same builder. Motion
 * is honored here as data: the token names CSS classes the frame defines, a
 * `prefers-reduced-motion` guard disables every animation, and a token of
 * `none` (or an unknown one) renders statically. Nothing is inferred from a
 * channel name: the caller decides what a surface receives.
 */

import { CONTRACTS } from '../registry.js';
import type { WidgetCspPolicy } from '../../domain/surface/contracts/DynamicWidgetContract.js';

export type GeneratedWidgetFrameInput = {
  readonly title: string;
  readonly html: string;
  readonly css?: string;
  readonly jsFunctions?: string;
  readonly jsExpressions?: string;
  readonly initialHeight?: number;
  /** Motion token from the universal vocabulary. */
  readonly motionToken?: string;
  readonly motionDurationMs?: number;
  readonly motionStaggerMs?: number;
  readonly externalScripts?: readonly string[];
  readonly csp?: WidgetCspPolicy;
};

export const GENERATED_WIDGET_FRAME_CONTRACT_VERSION = CONTRACTS.GENERATED_WIDGET_FRAME;

const BASE_STYLES = [
  ':root{color-scheme:light dark}',
  '*{box-sizing:border-box}',
  'body{margin:0;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif}',
  '[data-motion]{}',
  '@keyframes prism-reveal{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}',
  '@keyframes prism-fade-up{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}',
  '@keyframes prism-slide-in{from{opacity:0;transform:translateX(-16px)}to{opacity:1;transform:none}}',
  '@keyframes prism-grow{from{transform:scaleX(0)}to{transform:scaleX(1)}}',
  '@keyframes prism-pulse{0%,100%{opacity:1}50%{opacity:.65}}',
  '[data-motion="reveal"]{animation:prism-reveal var(--prism-duration,220ms) var(--prism-easing,ease-out) both}',
  '[data-motion="fade-up"]{animation:prism-fade-up var(--prism-duration,200ms) var(--prism-easing,ease-out) both}',
  '[data-motion="slide-in"]{animation:prism-slide-in var(--prism-duration,260ms) var(--prism-easing,ease-out) both}',
  '[data-motion="grow"]{animation:prism-grow var(--prism-duration,320ms) var(--prism-easing,ease-out) both;transform-origin:left center}',
  '[data-motion="pulse"]{animation:prism-pulse var(--prism-duration,240ms) var(--prism-easing,ease-in-out) both}',
  '[data-motion="reveal-stagger"]>*{animation:prism-reveal var(--prism-duration,180ms) var(--prism-easing,ease-out) both}',
  '[data-motion="reveal-stagger"]>*:nth-child(1){animation-delay:calc(var(--prism-stagger,40ms) * 0)}',
  '[data-motion="reveal-stagger"]>*:nth-child(2){animation-delay:calc(var(--prism-stagger,40ms) * 1)}',
  '[data-motion="reveal-stagger"]>*:nth-child(3){animation-delay:calc(var(--prism-stagger,40ms) * 2)}',
  '[data-motion="reveal-stagger"]>*:nth-child(4){animation-delay:calc(var(--prism-stagger,40ms) * 3)}',
  '[data-motion="reveal-stagger"]>*:nth-child(5){animation-delay:calc(var(--prism-stagger,40ms) * 4)}',
  '[data-motion="reveal-stagger"]>*:nth-child(6){animation-delay:calc(var(--prism-stagger,40ms) * 5)}',
  '@media (prefers-reduced-motion: reduce){*,*::before,*::after{animation:none !important;transition:none !important}}',
].join('\n');

export function buildGeneratedWidgetFrame(input: GeneratedWidgetFrameInput): string {
  const motionToken = String(input.motionToken ?? 'none');
  const durationMs = typeof input.motionDurationMs === 'number' ? input.motionDurationMs : 220;
  const staggerMs = typeof input.motionStaggerMs === 'number' ? input.motionStaggerMs : 40;
  const animated = motionToken !== 'none' && motionToken.length > 0;

  const csp = input.csp;
  const connectSrc = csp?.connectOrigins?.length ? ` connect-src ${csp.connectOrigins.join(' ')};` : '';
  const scriptSrc = csp?.allowedCdns?.length
    ? ` script-src ${csp.allowedCdns.join(' ')} 'unsafe-inline';`
    : " script-src 'unsafe-inline';";
  const cspMeta = `<meta http-equiv="Content-Security-Policy" content="default-src 'none';${scriptSrc} style-src 'unsafe-inline';${connectSrc} img-src data: https:; font-src data:;">`;

  const rootAttributes = animated ? ` data-motion="${escapeAttribute(motionToken)}"` : '';
  const styleVariables = animated
    ? `--prism-duration:${durationMs}ms;--prism-stagger:${staggerMs}ms;`
    : '';

  const externalScripts = (input.externalScripts ?? [])
    .filter((url) => url.startsWith('https://'))
    .map((url) => `<script src="${escapeAttribute(url)}"></script>`)
    .join('\n');

  const clientBridgeScript = `<script>
(function() {
  function notifyHeight() {
    var b = document.body, h = document.documentElement;
    var height = Math.max(b ? b.scrollHeight : 0, b ? b.offsetHeight : 0, h ? h.clientHeight : 0, h ? h.scrollHeight : 0);
    if (height > 30) parent.postMessage({ type: 'zavorth:widget-size', height: Math.min(Math.max(height, 60), 4000) }, '*');
  }
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(notifyHeight).observe(document.documentElement);
  window.addEventListener('load', notifyHeight);
  window.addEventListener('resize', notifyHeight);

  function send(p) {
    if (typeof p !== 'string' || !p.trim()) return false;
    if (p.trim().indexOf('/') === 0) return false;
    parent.postMessage({ type: 'zavorth:prompt', text: p.slice(0, 500) }, '*');
    parent.postMessage({ channel: 'zavorth.prism.state', type: 'prompt', text: p.slice(0, 500), userActivation: true }, '*');
    return true;
  }
  window.zavorth = { send: send, prompt: { send: send } };
  window.addEventListener('click', function(e) {
    var el = e.target && e.target.closest ? e.target.closest('[data-zavorth-send]') : null;
    if (el) send(el.getAttribute('data-zavorth-send') || '');
  }, true);
})();
</script>`;

  return [
    '<!DOCTYPE html>',
    '<html lang="en">',
    '<head>',
    '<meta charset="utf-8">',
    `<title>${escapeHtml(input.title)}</title>`,
    cspMeta,
    `<style>${BASE_STYLES}</style>`,
    input.css ? `<style>${input.css}</style>` : '',
    `<style>#zavorth-generated-root{${styleVariables}min-height:100%}</style>`,
    '</head>',
    '<body>',
    `<div id="zavorth-generated-root"${rootAttributes}>${input.html}</div>`,
    clientBridgeScript,
    input.jsFunctions ? `<script>${input.jsFunctions}</script>` : '',
    input.jsExpressions ? `<script>${input.jsExpressions}</script>` : '',
    externalScripts,
    '</body>',
    '</html>',
  ]
    .filter((line) => line.length > 0)
    .join('\n');
}

function escapeHtml(value: string): string {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function escapeAttribute(value: string): string {
  return escapeHtml(value).replace(/'/g, '&#39;');
}
