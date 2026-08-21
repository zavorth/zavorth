import { getZavorthControlClassicClientOverviewOperationsDashboardScript } from './ZavorthControlClassicClientOverviewOperationsDashboardScript.js';
import { getZavorthControlClassicClientOverviewOperationsHostScript } from './ZavorthControlClassicClientOverviewOperationsHostScript.js';

export function getZavorthControlClassicClientOverviewOperationsScript(): string {
  return [
    getZavorthControlClassicClientOverviewOperationsDashboardScript(),
    getZavorthControlClassicClientOverviewOperationsHostScript(),
  ].join('\n\n');
}

