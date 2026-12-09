// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { I18nProvider } from '@zavorth/ui';
import { parsePastedMcpJson } from '@/core/marketplace/EcosystemIntakeClient';
import { UnifiedEcosystemStudio } from '@/presentation/zones/marketplace/UnifiedEcosystemStudioModal';

describe('Onda 1 — Real MCP Builder, Agnostic Ingest & Plugin Kernel Studio', () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    container.remove();
  });

  it('parses Claude/Cursor mcpServers JSON cleanly for stdio and HTTP transports', () => {
    const valid = parsePastedMcpJson(
      JSON.stringify({
        mcpServers: {
          github: {
            command: 'npx',
            args: ['-y', '@modelcontextprotocol/server-github'],
            env: { GITHUB_TOKEN: 'ghp_example' },
          },
          linear: {
            url: 'https://mcp.linear.app/mcp',
          },
        },
      }),
    );

    expect(valid.ok).toBe(true);
    expect(valid.servers).toHaveLength(2);
    expect(valid.servers[0]?.id).toBe('github');
    expect(valid.servers[0]?.transport).toBe('stdio');
    expect(valid.servers[0]?.command).toBe('npx');
    expect(valid.servers[0]?.args).toEqual(['-y', '@modelcontextprotocol/server-github']);
    expect(valid.servers[0]?.env).toEqual({ GITHUB_TOKEN: 'ghp_example' });
    expect(valid.servers[1]?.id).toBe('linear');
    expect(valid.servers[1]?.transport).toBe('streamable-http');
    expect(valid.servers[1]?.url).toBe('https://mcp.linear.app/mcp');

    const invalid = parsePastedMcpJson('{ bad json');
    expect(invalid.ok).toBe(false);
    expect(invalid.servers).toHaveLength(0);
  });

  it('renders UnifiedEcosystemStudio, auto-fills MCP fields from pasted JSON, and switches tabs', () => {
    const root = createRoot(container);
    act(() => {
      root.render(
        <I18nProvider locale="pt">
          <UnifiedEcosystemStudio initialTab="mcp" />
        </I18nProvider>,
      );
    });

    // Open JSON paste box and apply Claude/Cursor MCP JSON
    act(() => {
      (container.querySelector('[data-testid="mcp-toggle-json-paste"]') as HTMLButtonElement).click();
    });

    const textarea = container.querySelector('[data-testid="mcp-json-paste-textarea"]') as HTMLTextAreaElement;
    const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value')?.set;
    act(() => {
      setter?.call(
        textarea,
        JSON.stringify({
          mcpServers: {
            postgres: { command: 'npx', args: ['-y', '@modelcontextprotocol/server-postgres'] },
          },
        }),
      );
      textarea.dispatchEvent(new Event('input', { bubbles: true }));
    });
    act(() => {
      (container.querySelector('[data-testid="mcp-apply-json-btn"]') as HTMLButtonElement).click();
    });

    const nameInput = container.querySelector('[data-testid="mcp-name-input"]') as HTMLInputElement;
    const cmdInput = container.querySelector('[data-testid="mcp-command-input"]') as HTMLInputElement;
    expect(nameInput.value).toBe('postgres');
    expect(cmdInput.value).toBe('npx');

    // Switch to Agnostic Ingest tab
    act(() => {
      (container.querySelector('[data-testid="ecosystem-tab-ingest"]') as HTMLButtonElement).click();
    });
    expect(container.querySelector('[data-testid="ecosystem-ingest-tab"]')).not.toBeNull();

    // Switch to Plugin Kernel & Forge tab
    act(() => {
      (container.querySelector('[data-testid="ecosystem-tab-kernel"]') as HTMLButtonElement).click();
    });
    expect(container.querySelector('[data-testid="ecosystem-kernel-tab"]')).not.toBeNull();

    act(() => root.unmount());
  });
});
