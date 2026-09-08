/**
 * One-shot reload when a deploy retires chunks the open page still references
 * (OpenClaw stale-chunk-reload pattern). The sessionStorage guard keeps a
 * broken deploy from reload-looping inside the same tab session.
 */

const RELOAD_FLAG = 'zv.stale-chunk-reloaded';

const STALE_CHUNK_PATTERNS = [
  /failed to fetch dynamically imported module/i,
  /error loading dynamically imported module/i,
  /importing a module script failed/i,
  /error loading chunk/i,
  /chunk load failed/i,
];

export function isStaleChunkLoadMessage(message: string): boolean {
  if (!message) return false;
  return STALE_CHUNK_PATTERNS.some((pattern) => pattern.test(message));
}

export function installStaleChunkReload(): void {
  if (typeof window === 'undefined') return;
  try {
    if (window.sessionStorage.getItem(RELOAD_FLAG) === '1') return;
  } catch {
    /* storage may be blocked; proceed without the loop guard */
  }

  const reloadOnce = () => {
    try {
      window.sessionStorage.setItem(RELOAD_FLAG, '1');
    } catch {
      /* ignore */
    }
    window.location.reload();
  };

  window.addEventListener('error', (event) => {
    if (isStaleChunkLoadMessage(String(event.message || ''))) {
      reloadOnce();
    }
  });

  window.addEventListener('unhandledrejection', (event) => {
    const reason = event.reason as { message?: string } | null | undefined;
    const message = reason?.message || String(reason ?? '');
    if (isStaleChunkLoadMessage(message)) {
      reloadOnce();
    }
  });
}
