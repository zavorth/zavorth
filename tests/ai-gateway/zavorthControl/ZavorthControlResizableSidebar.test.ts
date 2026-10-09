import React from 'react';
import { describe, expect, it } from '@jest/globals';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  ZavorthControlResizableSidebar,
  type SidebarSlotId,
} from '../../../src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthControlResizableSidebar.js';

describe('ZavorthControlResizableSidebar Suite (Web Dashboard OpenClaw Parity)', () => {
  const dummyModel = {
    operator: { userId: 'operator-123' },
  };
  const dummyViewModel = {
    agentRun: { id: 'run-alpha' },
  };

  it('renders with all modular sidebar tabs and resizer handle in default split mode', () => {
    const html = renderToStaticMarkup(
      React.createElement(ZavorthControlResizableSidebar, {
        initialSlot: 'studio' as SidebarSlotId,
        onSelectSlot: () => {},
        onClose: () => {},
        model: dummyModel,
        viewModel: dummyViewModel,
        defaultWidth: 560,
      }),
    );

    expect(html).toContain('zv-resizable-sidebar');
    expect(html).toContain('zv-resizable-sidebar__resizer');
    expect(html).toContain('Studio Canvas');
    expect(html).toContain('Terminal');
    expect(html).toContain('Skills');
    expect(html).toContain('Inspector');
    expect(html).toContain('aria-valuenow="560"');
    expect(html).toContain('Maximize Sidebar');
    expect(html).toContain('Close Sidebar');
  });

  it('renders the active studio canvas workbench inside the sidebar', () => {
    const html = renderToStaticMarkup(
      React.createElement(ZavorthControlResizableSidebar, {
        initialSlot: 'studio' as SidebarSlotId,
        onSelectSlot: () => {},
        onClose: () => {},
        model: dummyModel,
        viewModel: dummyViewModel,
      }),
    );

    expect(html).toContain('zv-resizable-sidebar__content-pane--canvas');
  });

  it('renders the terminal workspace when active slot is terminal', () => {
    const html = renderToStaticMarkup(
      React.createElement(ZavorthControlResizableSidebar, {
        initialSlot: 'terminal' as SidebarSlotId,
        onSelectSlot: () => {},
        onClose: () => {},
        model: dummyModel,
        viewModel: dummyViewModel,
      }),
    );

    expect(html).toContain('zv-resizable-sidebar__content-pane--terminal');
    expect(html).toContain('Developer Workspace');
  });

  it('renders the skill ecosystem catalog when active slot is skills', () => {
    const html = renderToStaticMarkup(
      React.createElement(ZavorthControlResizableSidebar, {
        initialSlot: 'skills' as SidebarSlotId,
        onSelectSlot: () => {},
        onClose: () => {},
        model: dummyModel,
        viewModel: dummyViewModel,
      }),
    );

    expect(html).toContain('bcc-skill-catalog');
    expect(html).toContain('Skills');
  });
});
