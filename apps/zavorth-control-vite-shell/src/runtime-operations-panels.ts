/**
 * Runtime Operations Panels
 * Defines operational panels for the dashboard
 */

export interface OperationPanel {
  id: string;
  title: string;
  sector: string;
  rows: OperationRow[];
}

export interface OperationRow {
  id: string;
  label: string;
  status: 'pending' | 'running' | 'completed' | 'failed';
  meta?: Record<string, unknown>;
}

export const runtimeOperationPanels: OperationPanel[] = [
  {
    id: 'workflow-queue',
    title: 'Workflow Queue',
    sector: 'cron',
    rows: [
      { id: 'wf-1', label: 'workflow queue', status: 'pending' },
    ],
  },
  {
    id: 'sales-os-pipeline',
    title: 'Sales OS Pipeline',
    sector: 'sales-os',
    rows: [],
  },
];

// HTML template strings for rendering
export const workflowQueueRowTemplate = '<td class="mono">workflow queue</td>';
export const sectorCronTemplate = "'sector-cron'";

export function getPanelForSector(sector: string): OperationPanel | undefined {
  return runtimeOperationPanels.find((panel) => panel.sector === sector);
}