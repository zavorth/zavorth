import type { ClipboardPort, I18nPort, ThemeTokensPort } from '../../shell/ports.js';
import type { DiagramRendererPort } from './diagram-renderer.port.js';
import { bindDiagramCopyAction, mountMermaidDiagram } from './mermaid-diagram.element.js';

export interface MermaidEnhancerDeps {
  readonly renderer: DiagramRendererPort;
  readonly theme: ThemeTokensPort;
  readonly i18n: I18nPort;
  readonly clipboard: ClipboardPort;
}

const MERMAID_FENCE = /```mermaid\s*\n([\s\S]*?)```/gi;

function extractMermaidSources(root: ParentNode): Array<{ pre: HTMLElement; source: string }> {
  const found: Array<{ pre: HTMLElement; source: string }> = [];
  const candidates = root.querySelectorAll('pre');
  for (const pre of Array.from(candidates)) {
    if (!(pre instanceof HTMLElement) || pre.hasAttribute('data-zv-diagram-done')) continue;
    const text = pre.textContent ?? '';
    MERMAID_FENCE.lastIndex = 0;
    const match = MERMAID_FENCE.exec(text);
    const code = pre.querySelector('code');
    const codeText = code?.textContent ?? '';
    const looksMermaid =
      match?.[1] ??
      (pre.dataset['language'] === 'mermaid' || code?.className.includes('mermaid') ? codeText : null);
    if (typeof looksMermaid === 'string' && looksMermaid.trim().length > 0) {
      found.push({ pre, source: looksMermaid.trim() });
    }
  }
  return found;
}

/**
 * Upgrades rendered ```mermaid fences inside the chat feed into live
 * <zv-mermaid-diagram> nodes. Runs on existing content and observes
 * appended stream nodes; each fence upgrades exactly once.
 */
export function enhanceMermaidDiagrams(feed: HTMLElement, deps: MermaidEnhancerDeps): () => void {
  const upgrade = (): void => {
    for (const { pre, source } of extractMermaidSources(feed)) {
      pre.setAttribute('data-zv-diagram-done', 'true');
      const host = document.createElement('div');
      host.className = 'zv-diagram-host';
      pre.replaceWith(host);
      const node = mountMermaidDiagram(host, { source, ...deps });
      bindDiagramCopyAction(host, deps.clipboard, () => source);
      void node;
    }
  };
  upgrade();
  const observer = new MutationObserver(() => upgrade());
  try {
    observer.observe(feed, { childList: true, subtree: true });
  } catch {
    observer.disconnect();
    return (): void => undefined;
  }
  return (): void => observer.disconnect();
}
