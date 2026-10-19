// @ts-nocheck
import { DashboardSurface } from './dashboard-surface';

const docs = `### Overview
Dashboard surface grid displaying pinned PrismUI widgets with responsive layouts.

### API
- \`widgets\`: Array of \`PrismWidgetSpec\` objects to render.
- \`onUnpin\`: Handler invoked when a widget is unpinned.
- \`onRefresh\`: Handler invoked to trigger widget reloads.
`;

export default {
  title: 'Surface/DashboardSurface',
  id: 'components-dashboard-surface',
  component: DashboardSurface,
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component: docs,
      },
    },
  },
};

export const Default = {
  render: () => (
    <DashboardSurface
      widgets={[
        {
          widgetId: 'w-cpu-metric',
          title: 'Cluster CPU Usage',
          template: 'metric-card',
          size: 'compact',
          pin: true,
          report: { value: '42%', status: 'nominal' },
        },
        {
          widgetId: 'w-qps-chart',
          title: 'Request Latency Distribution',
          template: 'chart-view',
          size: 'compact',
          pin: true,
        },
      ]}
      onUnpin={(id) => console.log('Unpinned widget:', id)}
      onRefresh={(id) => console.log('Refreshed widget:', id)}
    />
  ),
};

export const Empty = {
  render: () => (
    <DashboardSurface
      widgets={[]}
      onUnpin={(id) => console.log('Unpinned widget:', id)}
      onRefresh={(id) => console.log('Refreshed widget:', id)}
    />
  ),
};
