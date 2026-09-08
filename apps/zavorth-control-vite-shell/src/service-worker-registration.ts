/**
 * Registers the shell service worker in production builds only. Registration
 * is relative to the page so the worker scope covers exactly the shell's own
 * assets; failures degrade silently because the shell works without caching.
 */

type ViteImportMeta = ImportMeta & { readonly env?: { readonly PROD?: boolean } };

export function registerControlServiceWorker(): void {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  if (!(import.meta as ViteImportMeta).env?.PROD) return;
  if (typeof window === 'undefined' || window.location.protocol === 'file:') return;

  navigator.serviceWorker.register('sw.js').catch(() => {
    /* registration is best-effort; the shell runs un-cached without it */
  });
}
