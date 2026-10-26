import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { SurfaceWidgetStore } from '../../../src/domain/surface/widgets/SurfaceWidgetStore.js';
import { DashboardPinTool } from '../../../src/domain/ecosystem/tools/DashboardPinTool.js';
import { renderSurfaceBlock } from '../../../src/domain/surface/application/surface-response/SurfaceResponseUtils.js';
import type { SurfaceBlock } from '../../../src/domain/surface/application/surface-response/SurfaceResponseContract.js';

describe('SurfaceWidgetStore & DashboardPinTool (F22.2 Living Widgets)', () => {
  let tempDir: string;
  let dbPath: string;
  let store: SurfaceWidgetStore;

  beforeEach(async () => {
    tempDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'zavorth-widget-test-'));
    dbPath = path.join(tempDir, 'widgets.sqlite');
    store = new SurfaceWidgetStore({ dbPath });
  });

  afterEach(async () => {
    store.close();
    try {
      await fs.promises.rm(tempDir, { recursive: true, force: true });
    } catch {
      // Ignore cleanup error
    }
  });

  it('pins a table widget and returns a signed receipt', async () => {
    const tableBlock: SurfaceBlock = {
      kind: 'table',
      table: {
        title: 'Proposal Tracker',
        columns: [
          { key: 'proposalId', label: 'ID' },
          { key: 'status', label: 'Status' },
        ],
        rows: [
          { proposalId: 'P-101', status: 'Approved' },
          { proposalId: 'P-102', status: 'Pending Review' },
        ],
      },
    };

    const receipt = await store.pinWidget({
      sessionId: 'sess_123',
      widgetId: 'w_proposals',
      block: tableBlock,
      surfaceTarget: 'all',
      position: 1,
    });

    expect(receipt.action).toBe('pin');
    expect(receipt.widgetId).toBe('w_proposals');
    expect(receipt.sessionId).toBe('sess_123');
    expect(receipt.signature).toHaveLength(64);
    expect(receipt.receiptId.startsWith('rcpt_widget_')).toBe(true);

    const list = await store.listPinnedWidgets('sess_123');
    expect(list).toHaveLength(1);
    expect(list[0].widgetId).toBe('w_proposals');
    expect(list[0].block.kind).toBe('table');
  });

  it('pins chart and form blocks, updating and unpinning cleanly', async () => {
    const chartBlock: SurfaceBlock = {
      kind: 'chart',
      title: 'Monthly Volume',
      chartType: 'bar',
      labels: ['Jan', 'Feb', 'Mar'],
      datasets: [{ label: 'Sales', data: [100, 200, 300] }],
    };

    await store.pinWidget({
      sessionId: 'sess_abc',
      widgetId: 'w_chart',
      block: chartBlock,
      position: 0,
    });

    const updatedChart: SurfaceBlock = {
      kind: 'chart',
      title: 'Monthly Volume (Q1 Final)',
      chartType: 'bar',
      labels: ['Jan', 'Feb', 'Mar'],
      datasets: [{ label: 'Sales', data: [120, 220, 350] }],
    };

    const updateReceipt = await store.updateWidget('w_chart', updatedChart);
    expect(updateReceipt).not.toBeNull();
    expect(updateReceipt?.action).toBe('update');

    const widgets = await store.listPinnedWidgets('sess_abc');
    expect(widgets).toHaveLength(1);
    if (widgets[0].block.kind === 'chart') {
      expect(widgets[0].block.title).toBe('Monthly Volume (Q1 Final)');
    }

    const unpinReceipt = await store.unpinWidget('w_chart');
    expect(unpinReceipt?.action).toBe('unpin');

    const emptyList = await store.listPinnedWidgets('sess_abc');
    expect(emptyList).toHaveLength(0);
  });

  it('renders graceful text degradation for rich blocks in renderSurfaceBlock', () => {
    const chartBlock: SurfaceBlock = {
      kind: 'chart',
      title: 'Metrics',
      chartType: 'line',
      labels: ['A', 'B'],
      datasets: [{ label: 'Score', data: [10, 20] }],
    };
    const chartLines = renderSurfaceBlock(chartBlock);
    expect(chartLines[0]).toContain('[chart:line] Metrics');
    expect(chartLines[1]).toContain('- A: Score: 10');

    const imageBlock: SurfaceBlock = {
      kind: 'image',
      title: 'Architecture Diagram',
      url: 'https://example.com/arch.png',
    };
    const imageLines = renderSurfaceBlock(imageBlock);
    expect(imageLines[0]).toContain('[image] Architecture Diagram: https://example.com/arch.png');

    const formBlock: SurfaceBlock = {
      kind: 'form',
      title: 'User Profile Form',
      fields: [
        { id: 'username', label: 'Username', type: 'text', required: true },
        { id: 'age', label: 'Age', type: 'number' },
      ],
      submitAction: { id: 'submit_profile', label: 'Submit' },
    };
    const formLines = renderSurfaceBlock(formBlock);
    expect(formLines[0]).toContain('[form] User Profile Form');
    expect(formLines[1]).toContain('- Username (text) *');
    expect(formLines[3]).toContain('- Submit: submit_profile');
  });

  it('operates DashboardPinTool via agent command interface', async () => {
    const tool = new DashboardPinTool(store);

    const pinRes = await tool.execute({
      action: 'pin',
      sessionId: 'sess_tool',
      widgetId: 'widget_embed',
      block: {
        kind: 'embed-url',
        title: 'Status Portal',
        url: 'https://status.example.com',
      },
    });

    const parsedPin = JSON.parse(pinRes);
    expect(parsedPin.success).toBe(true);
    expect(parsedPin.action).toBe('pinned');

    const listRes = await tool.execute({
      action: 'list',
      sessionId: 'sess_tool',
    });
    const parsedList = JSON.parse(listRes);
    expect(parsedList.count).toBe(1);
    expect(parsedList.widgets[0].widgetId).toBe('widget_embed');

    const unpinRes = await tool.execute({
      action: 'unpin',
      widgetId: 'widget_embed',
    });
    const parsedUnpin = JSON.parse(unpinRes);
    expect(parsedUnpin.success).toBe(true);
    expect(parsedUnpin.action).toBe('unpinned');
  });
});
