import { sanitizeRenderedHtml } from '../../html-utils.js';
import { readZavorthAppContext, subscribeZavorthAppContext } from '../../shell/app-providers.js';
import { createMemoryStoragePort, type I18nPort, type StoragePort } from '../../shell/ports.js';
import { buildInboxEntries, filterDismissed } from './inbox-entries.js';
import { InboxDismissalStore } from './inbox-dismissals.js';
import { DEFAULT_INBOX_REFRESH_POLICY, type InboxRefreshPolicy } from './inbox.types.js';
import { InboxStore } from './inbox-store.js';
import { bindInboxPanelActions, renderInboxPanel } from './inbox-panel.view.js';

export interface NotificationInboxOptions {
  readonly i18n: I18nPort;
  readonly storage?: StoragePort;
  readonly refreshPolicy?: InboxRefreshPolicy;
  readonly now?: () => number;
}

const ELEMENT_TAG = 'zv-notification-inbox';

class ZavorthNotificationInboxElement extends HTMLElement {
  private store = new InboxStore();
  private dismissals = new InboxDismissalStore(createMemoryStoragePort());
  private options: NotificationInboxOptions | null = null;
  private detach: Array<() => void> = [];
  private timer: number | null = null;
  private lastFetch = 0;

  public configure(options: NotificationInboxOptions): void {
    this.options = options;
    this.store = new InboxStore({ now: options.now });
    this.dismissals = new InboxDismissalStore(options.storage ?? createMemoryStoragePort());
    this.dismissals.load();
    this.start();
  }

  public connectedCallback(): void {
    if (!this.options) return;
    this.start();
  }

  public disconnectedCallback(): void {
    this.stop();
  }

  public async refresh(): Promise<void> {
    if (!this.options) return;
    try {
      const context = readZavorthAppContext();
      const now = this.options.now?.() ?? Date.now();
      const entries = await buildInboxEntries(context, now);
      const visible = filterDismissed(entries, (id) => this.dismissals.isDismissed(id));
      this.dismissals.reconcile(new Set(entries.map((entry) => entry.id)));
      this.store.replace(visible);
      this.lastFetch = now;
    } catch {
      this.store.replace([]);
    }
    this.paint();
  }

  private start(): void {
    if (!this.options || this.detach.length > 0) return;
    const policy = this.options.refreshPolicy ?? DEFAULT_INBOX_REFRESH_POLICY;
    this.detach.push(this.store.subscribe(() => this.paint()));
    this.detach.push(
      subscribeZavorthAppContext(() => {
        void this.refresh();
      }),
    );
    this.detach.push(
      bindInboxPanelActions(this, {
        onRefresh: () => {
          void this.refresh();
        },
        onDismiss: (id) => {
          this.dismissals.dismiss(id, this.options?.now?.() ?? Date.now());
          this.store.remove(id);
        },
        onApprove: (id) => {
          const raw = id.replace(/^(approval|cron|auth|update):/, '');
          void readZavorthAppContext()
            .approvals.approve(raw)
            .then((ok) => {
              if (ok) {
                this.dismissals.dismiss(id, this.options?.now?.() ?? Date.now());
                this.store.remove(id);
              }
            })
            .catch(() => undefined);
        },
        onOpen: (id) => {
          const entry = this.store.read().entries.find((item) => item.id === id);
          if (entry?.sector) readZavorthAppContext().navigation.navigateToSector(entry.sector);
        },
      }),
    );
    const onVisible = (): void => {
      const now = this.options?.now?.() ?? Date.now();
      if (document.visibilityState === 'visible' && now - this.lastFetch > policy.visibleMaxAgeMs) {
        void this.refresh();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    this.detach.push(() => document.removeEventListener('visibilitychange', onVisible));
    this.timer = window.setInterval(() => {
      if (document.visibilityState !== 'visible') void this.refresh();
    }, policy.idleIntervalMs);
    void this.refresh();
  }

  private stop(): void {
    for (const release of this.detach) {
      try {
        release();
      } catch {
        continue;
      }
    }
    this.detach = [];
    if (this.timer !== null) {
      window.clearInterval(this.timer);
      this.timer = null;
    }
  }

  private paint(): void {
    if (!this.options) return;
    const html = renderInboxPanel(this.store.read(), this.options.i18n);
    this.innerHTML = sanitizeRenderedHtml(html, { allowTrustedUi: true });
  }
}

export function defineZavorthNotificationInbox(): void {
  if (typeof customElements !== 'undefined' && !customElements.get(ELEMENT_TAG)) {
    customElements.define(ELEMENT_TAG, ZavorthNotificationInboxElement);
  }
}

export function mountZavorthNotificationInbox(host: HTMLElement, options: NotificationInboxOptions): ZavorthNotificationInboxElement {
  defineZavorthNotificationInbox();
  const node = document.createElement(ELEMENT_TAG) as ZavorthNotificationInboxElement;
  host.appendChild(node);
  node.configure(options);
  return node;
}
