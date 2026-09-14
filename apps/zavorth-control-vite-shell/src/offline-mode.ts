const MUTATION_SELECTORS = [
  '[data-zavorth-approval-decision]',
  '[data-zavorth-remote-mesh-action]',
  '[data-cron-action]',
  '[data-cron-show-form]',
  '[data-cron-create-form] button[type="submit"]',
  '[data-memory-action]',
  '[data-zavorth-diff-apply]',
].join(',');

export function installOfflineMode(root: Document = document): () => void {
  const banner = root.querySelector<HTMLElement>('[data-offline-banner]');
  const view = root.defaultView;
  const update = (): void => {
    const offline = view?.navigator.onLine === false;
    root.documentElement.dataset.connectionState = offline ? 'offline' : 'online';
    if (banner) {
      banner.hidden = !offline;
      banner.textContent = offline
        ? 'Offline mode: live data is stale and mutating actions are disabled.'
        : '';
    }
    root.querySelectorAll<HTMLElement>(MUTATION_SELECTORS).forEach((element) => {
      element.toggleAttribute('disabled', offline);
      element.setAttribute('aria-disabled', String(offline));
    });
  };
  const guard = (event: Event): void => {
    if (view?.navigator.onLine !== false) return;
    const elementConstructor = view?.Element;
    const target = elementConstructor && event.target instanceof elementConstructor
      ? event.target.closest(MUTATION_SELECTORS)
      : null;
    if (!target) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  };
  root.addEventListener('click', guard, true);
  root.addEventListener('submit', guard, true);
  view?.addEventListener('online', update);
  view?.addEventListener('offline', update);
  update();
  return () => {
    root.removeEventListener('click', guard, true);
    root.removeEventListener('submit', guard, true);
    view?.removeEventListener('online', update);
    view?.removeEventListener('offline', update);
  };
}
