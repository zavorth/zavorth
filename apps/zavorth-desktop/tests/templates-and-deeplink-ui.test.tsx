// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@zavorth/ui';

const mocks = vi.hoisted(() => ({
  fetchGatewayHttpJson: vi.fn(),
  saveRealMcpServer: vi.fn(async () => ({ ok: true })),
  fetchGatewayMcpCatalog: vi.fn(async () => ({ servers: [] })),
  saveBot: vi.fn(),
  openSurface: vi.fn(),
  openSettings: vi.fn(),
  selectionSet: vi.fn(),
}));

vi.mock('@/core/gateway/gatewayHttpClient', () => ({
  fetchGatewayHttpJson: mocks.fetchGatewayHttpJson,
}));
vi.mock('@/core/marketplace/EcosystemIntakeClient', () => ({
  saveRealMcpServer: mocks.saveRealMcpServer,
}));
vi.mock('@/core/settings/DomainRuntimeConsumers', () => ({
  fetchGatewayMcpCatalog: mocks.fetchGatewayMcpCatalog,
}));
vi.mock('@/core/session/SessionBus', () => ({
  saveBot: mocks.saveBot,
}));
vi.mock('@/core/shell/SurfaceBus', () => ({
  openSurface: mocks.openSurface,
}));
vi.mock('@/core/settings/SettingsBus', () => ({
  openSettings: mocks.openSettings,
  settingsMcpServerSelectionStore: { set: mocks.selectionSet },
}));

import {
  $mcpInstallState,
  requestMcpInstallFromDeepLink,
} from '@/core/marketplace/mcpDeepLink';
import { TemplateCatalogSection } from '@/presentation/zones/marketplace/TemplateCatalogSection';
import { McpInstallDeepLinkDialog } from '@/presentation/zones/marketplace/McpInstallDeepLinkDialog';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const roots: Root[] = [];

function renderWithI18n(ui: React.ReactElement): HTMLElement {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  roots.push(root);
  act(() => {
    root.render(<I18nProvider locale="en">{ui}</I18nProvider>);
  });
  return container;
}

async function flush(times = 4): Promise<void> {
  for (let i = 0; i < times; i++) {
    await act(async () => {
      await Promise.resolve();
    });
  }
}

function clickByText(container: HTMLElement, needle: string): boolean {
  const els = [...container.querySelectorAll('button')];
  const el = els.find((b) => (b.textContent ?? '').toLowerCase().includes(needle.toLowerCase()));
  if (!el) return false;
  act(() => {
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  });
  return true;
}

const entry = {
  id: 'suporte-24h',
  category: 'support',
  channel: 'builtin',
  nameKey: 'templates.suporte-24h.name',
  summaryKey: 'templates.suporte-24h.summary',
  color: '#2563eb',
  shape: 'orb',
  contents: { skills: ['triagem-suporte'], integrations: [], automations: ['Daily support summary'], hasInstructions: true },
};

const detail = {
  id: 'suporte-24h',
  category: 'support',
  color: '#2563eb',
  shape: 'orb',
  contents: {
    instructions: '# Support 24/7\n\nDiagnose before proposing a fix.',
    skills: [{ slug: 'triagem-suporte', name: 'Support Triage', description: 'Classify requests.' }],
    integrations: [],
    automations: [{ name: 'Daily support summary', cron: '0 18 * * 1-5' }],
  },
};

const plan = {
  operation: 'add',
  templateId: 'suporte-24h',
  planIntegrity: 'a'.repeat(64),
  creates: [
    { kind: 'agent', id: 'template-suporte-24h' },
    { kind: 'skill', id: 'triagem-suporte' },
    { kind: 'automation', id: 'Daily support summary' },
  ],
  requirements: [],
  risks: [],
};

const applied = {
  ok: true,
  agentId: 'template-suporte-24h',
  status: 'applied',
  readiness: { ready: true, requirements: [] },
  receipts: [{ kind: 'agent', id: 'template-suporte-24h', status: 'added' }],
  botDefinition: {
    id: 'template-suporte-24h',
    name: 'Support 24/7',
    instructions: '# Support 24/7',
    color: '#2563eb',
    shape: 'orb',
  },
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.fetchGatewayHttpJson.mockImplementation(async (url: string) => {
    if (url.startsWith('/api/templates/catalog')) return { ok: true, status: 200, data: { entries: [entry] } };
    if (url.startsWith('/api/templates/detail')) return { ok: true, status: 200, data: { template: detail } };
    if (url === '/api/templates/add/plan') return { ok: true, status: 200, data: { plan } };
    if (url === '/api/templates/add/apply') return { ok: true, status: 200, data: { result: applied } };
    return { ok: false, status: 404, data: null, error: 'not found' };
  });
  mocks.saveRealMcpServer.mockResolvedValue({ ok: true });
  mocks.fetchGatewayMcpCatalog.mockResolvedValue({ servers: [] });
  $mcpInstallState.set(null);
});

afterEach(() => {
  while (roots.length > 0) {
    const root = roots.pop()!;
    act(() => root.unmount());
  }
  document.body.innerHTML = '';
});

describe('TemplateCatalogSection', () => {
  it('lists templates, shows instructions, applies and persists the bot', async () => {
    const container = renderWithI18n(<TemplateCatalogSection />);
    await flush();

    expect(container.querySelector('[data-testid="template-card-suporte-24h"]')).not.toBeNull();
    expect(container.textContent).toContain('Support 24/7');

    const card = container.querySelector('[data-testid="template-card-suporte-24h"]') as HTMLElement;
    const applyButton = card.querySelector('button') as HTMLElement;
    act(() => {
      applyButton.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    });
    await flush();
    expect(clickByText(container, 'Instructions')).toBe(true);
    await flush();
    expect(container.textContent).toContain('Diagnose before proposing a fix.');

    const applyButtons = [...container.querySelectorAll('button')].filter((b) =>
      (b.textContent ?? '').includes('Apply template'));
    const footerApply = applyButtons[applyButtons.length - 1] as HTMLElement;
    expect(footerApply).toBeDefined();
    act(() => {
      footerApply.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    });
    await flush(8);

    expect(container.textContent).toContain('Template applied');
    expect(mocks.saveBot).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'template-suporte-24h', agentsMd: '# Support 24/7' }),
    );
    const applyCall = mocks.fetchGatewayHttpJson.mock.calls.find((c) => c[0] === '/api/templates/add/apply');
    expect(applyCall).toBeDefined();
    expect(applyCall?.[1]?.body).toContain(plan.planIntegrity);
  });
});

describe('McpInstallDeepLinkDialog', () => {
  it('shows the effective config with redacted env and saves through intake', async () => {
    const config = Buffer.from(
      JSON.stringify({ command: 'npx', args: ['-y', 'server-x'], env: { TOKEN: 'sekret-value' } }),
      'utf8',
    ).toString('base64url');
    act(() => {
      requestMcpInstallFromDeepLink({ name: 'github-alias', config });
    });

    const container = renderWithI18n(<McpInstallDeepLinkDialog />);
    await flush();

    expect(container.querySelector('[data-testid="mcp-install-deeplink-dialog"]')).not.toBeNull();
    expect(container.textContent).toContain('${env:TOKEN}');
    expect(container.textContent).not.toContain('sekret-value');
    expect(container.textContent).toContain('local command');

    expect(clickByText(container, 'Install server')).toBe(true);
    await flush(8);

    expect(mocks.saveRealMcpServer).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'github-alias', transport: 'stdio', command: 'npx', confirmRisk: true }),
    );
    expect($mcpInstallState.get()).toBeNull();
    expect(mocks.openSettings).toHaveBeenCalledWith('toolset');
  });

  it('renders the rejection dialog for an invalid link', async () => {
    act(() => {
      requestMcpInstallFromDeepLink({ name: 'bad name!', config: 'e30' });
    });
    const container = renderWithI18n(<McpInstallDeepLinkDialog />);
    await flush();
    expect(container.querySelector('[data-testid="mcp-install-error-dialog"]')).not.toBeNull();
    expect(container.textContent).toContain('valid server name');
  });
});
