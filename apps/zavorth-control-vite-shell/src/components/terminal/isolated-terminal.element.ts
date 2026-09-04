import { escapeHtml, sanitizeRenderedHtml } from '../../html-utils.js';
import type { I18nPort } from '../../shell/ports.js';
import { createIsolatedTerminalSession, type IsolatedTerminalSession } from './isolated-terminal.factory.js';
import type { PtyTransportPort } from './terminal-session.port.js';

export interface PtyRegistryEntry {
  readonly sessionId: string;
  readonly label: string;
}

export interface RegistryAwareTransport extends PtyTransportPort {
  listSessions(): Promise<readonly PtyRegistryEntry[]>;
}

export interface IsolatedTerminalViewOptions {
  readonly sessionId?: string;
  readonly transport: PtyTransportPort;
  readonly i18n: I18nPort;
}

const ELEMENT_TAG = 'zv-isolated-terminal';

function isRegistryAware(transport: PtyTransportPort): transport is RegistryAwareTransport {
  return typeof (transport as Partial<RegistryAwareTransport>).listSessions === 'function';
}

class ZavorthIsolatedTerminalElement extends HTMLElement {
  private options: IsolatedTerminalViewOptions | null = null;
  private session: IsolatedTerminalSession | null = null;
  private grid: HTMLElement | null = null;
  private input: HTMLInputElement | null = null;
  private statusLine: HTMLElement | null = null;
  private picker: HTMLSelectElement | null = null;
  private unsubscribe: (() => void) | null = null;
  private registryLoaded = false;

  public configure(options: IsolatedTerminalViewOptions): void {
    this.options = options;
    this.mount();
    if (options.sessionId) this.attach(options.sessionId);
    else void this.loadRegistry().catch(() => undefined);
  }

  public attach(sessionId: string): void {
    if (!this.options || !sessionId) return;
    try {
      this.unsubscribe?.();
    } catch {
      // Ignore previous teardown errors.
    }
    this.session?.stop();
    this.session = createIsolatedTerminalSession({ sessionId, transport: this.options.transport });
    this.unsubscribe = this.session.subscribe(() => this.paint());
    this.session.start();
    this.paint();
  }

  public disconnectedCallback(): void {
    try {
      this.unsubscribe?.();
    } catch {
      // Ignore teardown errors.
    }
    this.session?.stop();
    this.session = null;
  }

  private async loadRegistry(): Promise<void> {
    if (!this.options || !isRegistryAware(this.options.transport)) {
      this.paint();
      return;
    }
    try {
      const entries = await this.options.transport.listSessions();
      if (entries.length === 1 && entries[0]) this.attach(entries[0].sessionId);
      else this.paint();
    } catch {
      this.paint();
    }
  }

  private mount(): void {
    if (!this.options || this.grid) return;
    const label = this.options.i18n.translate('terminal.title', 'Terminal session');
    const connect = this.options.i18n.translate('terminal.connect', 'Connect');
    this.innerHTML = sanitizeRenderedHtml(
      `<section class="zv-terminal" aria-label="${escapeHtml(label)}">
        <div class="zv-terminal__bar"><select data-zv-terminal-picker aria-label="${escapeHtml(connect)}"></select>
        <button type="button" data-zv-terminal-connect>${escapeHtml(connect)}</button></div>
        <div class="zv-terminal__status" data-zv-terminal-status></div>
        <pre class="zv-terminal__grid" data-zv-terminal-grid tabindex="0"></pre>
        <form data-zv-terminal-form><input data-zv-terminal-input autocomplete="off" spellcheck="false" /></form>
      </section>`,
      { allowTrustedUi: true },
    );
    this.grid = this.querySelector('[data-zv-terminal-grid]');
    this.input = this.querySelector('[data-zv-terminal-input]');
    this.statusLine = this.querySelector('[data-zv-terminal-status]');
    this.picker = this.querySelector('[data-zv-terminal-picker]');
    const form = this.querySelector('[data-zv-terminal-form]');
    form?.addEventListener('submit', (event) => {
      event.preventDefault();
      const value = this.input?.value ?? '';
      if (!value || !this.session) return;
      if (this.input) this.input.value = '';
      void this.session.write(`${value}\n`).then((accepted) => {
        if (!accepted) this.noteGovernance();
      }).catch(() => undefined);
    });
    this.querySelector('[data-zv-terminal-connect]')?.addEventListener('click', () => {
      const selected = this.picker?.value ?? '';
      if (selected) this.attach(selected);
    });
    this.paint();
  }

  private noteGovernance(): void {
    if (!this.options || !this.statusLine) return;
    const hint = this.options.i18n.translate('terminal.writeGated', 'Input needs approval in Approvals.');
    this.statusLine.textContent = `${this.statusLine.textContent ?? ''} · ${hint}`;
  }

  private paint(): void {
    if (!this.options) return;
    if (this.picker && !this.registryLoaded && isRegistryAware(this.options.transport)) {
      this.registryLoaded = true;
      void this.options.transport.listSessions().then((entries) => {
        if (!this.picker) return;
        for (const entry of entries) {
          const option = document.createElement('option');
          option.value = entry.sessionId;
          option.textContent = entry.label;
          this.picker?.appendChild(option);
        }
      }).catch(() => undefined);
    }
    const snapshot = this.session?.readSnapshot() ?? null;
    if (this.statusLine) {
      this.statusLine.textContent = snapshot
        ? `${snapshot.sessionId} · ${snapshot.status}${snapshot.error ? ` · ${snapshot.error}` : ''}`
        : this.options.i18n.translate('terminal.disconnected', 'No session attached.');
    }
    if (this.grid && this.session) {
      this.grid.textContent = this.session.readTail(200).join('\n');
      this.grid.scrollTop = this.grid.scrollHeight;
    }
  }
}

export function defineZavorthIsolatedTerminal(): void {
  if (typeof customElements !== 'undefined' && !customElements.get(ELEMENT_TAG)) {
    customElements.define(ELEMENT_TAG, ZavorthIsolatedTerminalElement);
  }
}

export function mountIsolatedTerminal(host: HTMLElement, options: IsolatedTerminalViewOptions): ZavorthIsolatedTerminalElement {
  defineZavorthIsolatedTerminal();
  const node = document.createElement(ELEMENT_TAG) as ZavorthIsolatedTerminalElement;
  host.appendChild(node);
  node.configure(options);
  return node;
}
