/**
 * Dashboard Surface Registry
 * Central registry for dashboard surface sectors and island IDs
 */

export const DASHBOARD_REACT_ISLAND_SECTOR_IDS = [
  'overview',
  'sales-os',
  'instances',
  'channels',
  'sessions',
  'cron',
  'agents',
  'skills',
  'config',
] as const;

export type DashboardSectorId = (typeof DASHBOARD_REACT_ISLAND_SECTOR_IDS)[number];

export const SECTOR_ISLAND_MAP: Record<DashboardSectorId, string[]> = {
  overview: ['WorkOverviewIsland', 'ReviewApprovalsIsland', 'ProofReceiptsIsland'],
  'sales-os': ['AgentsIsland', 'SkillsIsland', 'ConfigIsland'],
  instances: ['ChannelsIsland', 'SessionsIsland', 'CronIsland'],
  channels: ['ChannelsIsland'],
  sessions: ['SessionsIsland'],
  cron: ['CronIsland'],
  agents: ['AgentsIsland'],
  skills: ['SkillsIsland'],
  config: ['ConfigIsland'],
};

export function getIslandsForSector(sector: DashboardSectorId): string[] {
  return SECTOR_ISLAND_MAP[sector] || [];
}

export function isValidSector(sector: string): sector is DashboardSectorId {
  return DASHBOARD_REACT_ISLAND_SECTOR_IDS.includes(sector as DashboardSectorId);
}