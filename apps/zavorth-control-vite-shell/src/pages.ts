/**
 * Pages configuration for Zavorth Control
 * Defines page routes and island mounting
 */

import { mountDashboardReactIslands } from './react/mountDashboardReactIslands';

// Import island components
import {
  WorkOverviewIsland,
  ReviewApprovalsIsland,
  ProofReceiptsIsland,
  ChannelsIsland,
  SessionsIsland,
  CronIsland,
  AgentsIsland,
  SkillsIsland,
  ConfigIsland,
} from './react/DashboardReactIslands';

export const pages = [
  {
    path: '/control/overview',
    islands: [WorkOverviewIsland],
    mount: mountDashboardReactIslands,
  },
  {
    path: '/control/review',
    islands: [ReviewApprovalsIsland],
    mount: mountDashboardReactIslands,
  },
  {
    path: '/control/proof',
    islands: [ProofReceiptsIsland],
    mount: mountDashboardReactIslands,
  },
  {
    path: '/control/channels',
    islands: [ChannelsIsland],
    mount: mountDashboardReactIslands,
  },
  {
    path: '/control/sessions',
    islands: [SessionsIsland],
    mount: mountDashboardReactIslands,
  },
  {
    path: '/control/cron',
    islands: [CronIsland],
    mount: mountDashboardReactIslands,
  },
  {
    path: '/control/agents',
    islands: [AgentsIsland],
    mount: mountDashboardReactIslands,
  },
  {
    path: '/control/skills',
    islands: [SkillsIsland],
    mount: mountDashboardReactIslands,
  },
  {
    path: '/control/config',
    islands: [ConfigIsland],
    mount: mountDashboardReactIslands,
  },
];

// Legacy populate functions removed for:
// - sector-overview
// - sector-sales-os
// - sector-instances
// - sector-channels
// - sector-sessions
// - sector-cron

export function initPolicySimulatorUi(): void {
  console.log('[Policy Simulator] UI initialized');
}

export function mountDashboardReactIslandsWrapper(): void {
  mountDashboardReactIslands();
}