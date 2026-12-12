import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { I18nProvider } from '@zavorth/ui';
import { describe, expect, it, beforeEach, afterEach } from 'vitest';
import { parseExternalChatExport } from '../src/presentation/zones/session-import/SessionHistoryImporter';
import { parseBulkEnvBlock } from '../src/presentation/zones/settings/panels/VaultSettingsPanel';
import {
  EcosystemWorkshopPanel,
  isAllowedSandboxUrl,
} from '../src/presentation/zones/settings/panels/EcosystemWorkshopPanel';

describe('Phase 3 — Session Importer, Memory Wiki, Bulk .env & Sandboxed MCP Apps', () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    localStorage.clear();
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    container.remove();
  });

  it('parses ChatGPT, Claude, and Codex JSONL conversation exports', () => {
    const chatgpt = JSON.stringify([
      {
        id: 'cg-1',
        title: 'Architecture Review',
        mapping: {
          n1: { message: { author: { role: 'user' }, content: { parts: ['Audit DDD layers'] } } },
          n2: { message: { author: { role: 'assistant' }, content: { parts: ['Layers are clean.'] } } },
        },
      },
    ]);
    const cgParsed = parseExternalChatExport(chatgpt);
    expect(cgParsed).toHaveLength(1);
    expect(cgParsed[0]?.source).toBe('chatgpt');
    expect(cgParsed[0]?.turns).toHaveLength(2);

    const claude = JSON.stringify([
      {
        uuid: 'cl-1',
        name: 'Claude Design Chat',
        chat_messages: [
          { sender: 'human', text: 'Critique this UI' },
          { sender: 'assistant', text: 'Reduce border noise.' },
        ],
      },
    ]);
    const clParsed = parseExternalChatExport(claude);
    expect(clParsed).toHaveLength(1);
    expect(clParsed[0]?.source).toBe('claude');
    expect(clParsed[0]?.turns).toHaveLength(2);

    const codex = '{"role":"user","content":"Fix tests"}\n{"role":"assistant","content":"Done"}';
    const cxParsed = parseExternalChatExport(codex);
    expect(cxParsed).toHaveLength(1);
    expect(cxParsed[0]?.source).toBe('codex');
    expect(cxParsed[0]?.turns).toHaveLength(2);
  });

  it('parses multi-line .env blocks safely into env: keys', () => {
    const raw = `
      # Comment line
      export OPENAI_API_KEY="sk-test-123"
      ANTHROPIC_API_KEY='sk-ant-456'
      env:CUSTOM_TOKEN=abc_def
      INVALID_LINE_WITHOUT_EQUALS
    `;
    const pairs = parseBulkEnvBlock(raw);
    expect(pairs).toEqual([
      { key: 'env:OPENAI_API_KEY', value: 'sk-test-123' },
      { key: 'env:ANTHROPIC_API_KEY', value: 'sk-ant-456' },
      { key: 'env:CUSTOM_TOKEN', value: 'abc_def' },
    ]);
  });

  it('enforces safe URL boundaries for sandboxed MCP Apps and Portals', () => {
    expect(isAllowedSandboxUrl('https://linear.app/team')).toBe(true);
    expect(isAllowedSandboxUrl('http://localhost:3000/app')).toBe(true);
    expect(isAllowedSandboxUrl('javascript:alert(1)')).toBe(false);
    expect(isAllowedSandboxUrl('file:///etc/passwd')).toBe(false);
    expect(isAllowedSandboxUrl('http://insecure.example.com')).toBe(false);
  });

  it('renders EcosystemWorkshopPanel and embeds a sandboxed MCP App iframe', () => {
    const root = createRoot(container);
    act(() => {
      root.render(
        <I18nProvider locale="pt">
          <EcosystemWorkshopPanel />
        </I18nProvider>,
      );
    });

    act(() => {
      (container.querySelector('[data-testid="workshop-tab-apps"]') as HTMLButtonElement).click();
    });

    const setInput = (selector: string, value: string) => {
      const el = container.querySelector(selector) as HTMLInputElement;
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
      setter?.call(el, value);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    };

    const form = container.querySelector('form') as HTMLFormElement;
    act(() => {
      setInput('[data-testid="portal-name-input"]', 'Local Metrics');
      setInput('[data-testid="portal-url-input"]', 'http://localhost:4173');
    });
    act(() => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });

    const iframe = container.querySelector('iframe');
    expect(iframe).not.toBeNull();
    expect(iframe?.getAttribute('sandbox')).toBe('allow-scripts allow-forms');

    act(() => root.unmount());
  });
});
