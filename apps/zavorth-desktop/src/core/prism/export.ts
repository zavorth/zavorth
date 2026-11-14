/**
 * export.ts (Desktop PrismUI)
 *
 * Export utilities for sandboxed living surfaces:
 * - Copy snapshot PNG to clipboard
 * - Download standalone HTML bundle
 * - Copy reactive state / JSON payload to clipboard
 */

export async function copyWidgetStateJson(state: unknown): Promise<boolean> {
  try {
    const text = JSON.stringify(state ?? {}, null, 2);
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export function downloadWidgetHtml(title: string, srcDoc: string): void {
  const safeName = title.trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '-') || 'widget';
  const blob = new Blob([srcDoc], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${safeName}.html`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
