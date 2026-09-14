import { clientLogger } from './clientLogger';

/**
 * Copy text with Clipboard API support and an HTTP-compatible fallback.
 */
export async function copyToClipboard(text: string): Promise<boolean> {
  if (
    typeof navigator !== 'undefined' &&
    navigator.clipboard &&
    typeof window !== 'undefined' &&
    window.isSecureContext
  ) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (error: unknown) {
      clientLogger.warn('[clipboard] Clipboard API failed', error);
    }
  }

  if (typeof document === 'undefined' || !document.body) return false;
  const textArea = document.createElement('textarea');
  textArea.value = text;
  textArea.style.cssText = 'position:fixed;top:0;left:-9999px;opacity:0;pointer-events:none;';
  let appended = false;
  try {
    document.body.appendChild(textArea);
    appended = true;
    textArea.focus();
    textArea.select();
    return document.execCommand('copy');
  } catch (error: unknown) {
    clientLogger.warn('[clipboard] legacy copy failed', error);
    return false;
  } finally {
    if (appended && document.body.contains(textArea)) document.body.removeChild(textArea);
  }
}
