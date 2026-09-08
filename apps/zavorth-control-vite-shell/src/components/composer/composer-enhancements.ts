/**
 * Provider color contract: brands with an official --b-brand-* token keep
 * their identity; every other provider derives a stable color from the
 * session palette by name hash, so new providers need no code change.
 */
const BRAND_TOKENS: Record<string, string> = {
  nvidia: '--b-brand-nvidia',
  google: '--b-brand-google',
  openai: '--b-brand-codex',
  codex: '--b-brand-codex',
  claude: '--b-brand-claude',
  anthropic: '--b-brand-claude',
};

const FALLBACK_TOKENS = [
  '--b-session-color-blue',
  '--b-session-color-green',
  '--b-session-color-purple',
  '--b-session-color-orange',
  '--b-session-color-pink',
  '--b-session-color-cyan',
  '--b-session-color-yellow',
  '--b-session-color-red',
];

function providerColorValue(providerLabel: string): string {
  const key = providerLabel.trim().toLowerCase();
  const brand = BRAND_TOKENS[key];
  if (brand) return `var(${brand})`;
  let hash = 0;
  for (const character of key) hash = (hash * 31 + character.charCodeAt(0)) >>> 0;
  return `var(${FALLBACK_TOKENS[hash % FALLBACK_TOKENS.length]})`;
}

const TOKENS_WARNING_AT = 1500;
const TOKENS_DANGER_AT = 2500;

const MISSION_DESCRIPTIONS: Record<string, string> = {
  'organize-day': 'Plan, prioritize, and validate pending tasks safely.',
  'review-workspace': 'Check integrity, modified files, and known risks.',
  'check-memory': 'Active scopes, cached documents, and next actions.',
  'summarize-pdf': 'Read a local document and produce a cited summary.',
};

export function upgradeSuggestionChips(container: HTMLElement): void {
  if (container.dataset.enhancedTemplate === 'enhanced-suggestion-grid') {
    return;
  }

  const chips = Array.from(container.children) as HTMLElement[];
  container.textContent = '';
  container.dataset.enhancedTemplate = 'enhanced-suggestion-grid';

  const grid = document.createElement('div');
  grid.className = 'suggestion-chips__grid';

  for (const [index, chip] of chips.entries()) {
    const mission = chip.getAttribute('data-mission') || chip.getAttribute('data-prompt') || '';
    const titleNode = chip.querySelector('span:not([class])') ?? chip.querySelector('span');
    const iconNode = chip.querySelector('svg');

    chip.className = 'suggestion-card';
    chip.style.setProperty('--stagger-delay', `${index * 80}ms`);

    if (iconNode) {
      const icon = document.createElement('span');
      icon.className = 'suggestion-card__icon';
      icon.appendChild(iconNode);
      chip.prepend(icon);
    }

    if (titleNode) {
      titleNode.className = 'suggestion-card__title';
    }

    const desc = document.createElement('p');
    desc.className = 'suggestion-card__desc';
    desc.textContent = MISSION_DESCRIPTIONS[mission] ?? '';

    const chevron = document.createElement('span');
    chevron.className = 'suggestion-card__cta';
    chevron.setAttribute('aria-hidden', 'true');
    chevron.innerHTML =
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg>';

    chip.append(desc, chevron);
    grid.appendChild(chip);
  }

  container.appendChild(grid);
}

export function renderProviderChip(
  container: HTMLElement | null,
  profile: { providerLabel: string; modelLabel: string; effortLabel: string; routeLabel: string },
  onClick: () => void,
): HTMLButtonElement {
  const color = providerColorValue(profile.providerLabel);
  const chip = document.createElement('button');
  chip.type = 'button';
  chip.className = 'composer-provider-chip';
  chip.title = `${profile.providerLabel} / ${profile.modelLabel} (${profile.routeLabel}) — ${profile.effortLabel}`;
  chip.setAttribute(
    'aria-label',
    `Provider ${profile.providerLabel}, model ${profile.modelLabel}, route ${profile.routeLabel}, effort ${profile.effortLabel} — abre seleção de modelo`,
  );

  const dot = document.createElement('span');
  dot.className = 'composer-provider-chip__dot';
  dot.style.background = color;
  dot.setAttribute('aria-hidden', 'true');

  const text = document.createElement('span');
  text.className = 'composer-provider-chip__text';

  const provider = document.createElement('strong');
  provider.className = 'composer-provider-chip__provider';
  provider.textContent = profile.providerLabel;

  const model = document.createElement('span');
  model.className = 'composer-provider-chip__model';
  model.textContent = profile.modelLabel;

  const chevron = document.createElement('span');
  chevron.className = 'composer-provider-chip__chevron';
  chevron.setAttribute('aria-hidden', 'true');
  chevron.innerHTML =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg>';

  text.append(provider, model);
  chip.append(dot, text, chevron);
  chip.addEventListener('click', onClick);

  const existing = container?.querySelector('.composer-provider-chip');
  if (existing && container) {
    container.replaceChild(chip, existing);
  }

  return chip;
}

export function renderTokenMeter(element: HTMLElement | null, tokenCount: number): void {
  const host = element ?? document.getElementById('token-count');
  if (!host) return;

  const ratio = Math.min(1, tokenCount / TOKENS_DANGER_AT);
  const pct = Math.round(ratio * 100);
  const state = tokenCount >= TOKENS_DANGER_AT ? 'danger' : tokenCount >= TOKENS_WARNING_AT ? 'warning' : 'ok';

  host.className = 'compose-dock__token-count';
  host.setAttribute('aria-live', 'polite');
  host.setAttribute('aria-atomic', 'true');
  host.dataset.state = state;
  host.style.setProperty('--token-fill', `${pct}%`);
}
