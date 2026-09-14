export type DashboardCommandContext = {
  navigate: (sector: string) => void;
  openPalette: () => void;
  showNotice: (message: string) => void;
};

export type DashboardCommand = {
  id: string;
  label: string;
  scope: 'navigation' | 'inspect' | 'safe';
  requiresApproval: boolean;
  execute: (context: DashboardCommandContext) => void;
};

export function createDashboardCommandRegistry(): DashboardCommand[] {
  return [
    { id: 'navigate.work', label: 'Open Work', scope: 'navigation', requiresApproval: false, execute: ({ navigate }) => navigate('overview') },
    { id: 'navigate.chat', label: 'Open Chat', scope: 'navigation', requiresApproval: false, execute: ({ navigate }) => navigate('terminal') },
    { id: 'navigate.memory', label: 'Open Memory', scope: 'navigation', requiresApproval: false, execute: ({ navigate }) => navigate('nodes') },
    { id: 'navigate.sessions', label: 'Open Sessions', scope: 'navigation', requiresApproval: false, execute: ({ navigate }) => navigate('sessions') },
    { id: 'navigate.cron', label: 'Open Scheduled Work', scope: 'navigation', requiresApproval: false, execute: ({ navigate }) => navigate('cron') },
    { id: 'navigate.receipts', label: 'Open Receipts', scope: 'navigation', requiresApproval: false, execute: ({ navigate }) => navigate('instances') },
    { id: 'inspect.health', label: 'Inspect Runtime Health', scope: 'inspect', requiresApproval: false, execute: ({ navigate }) => navigate('overview') },
    { id: 'inspect.channels', label: 'Inspect Channels', scope: 'inspect', requiresApproval: false, execute: ({ navigate }) => navigate('channels') },
    { id: 'safe.new-session', label: 'Start New Session', scope: 'safe', requiresApproval: false, execute: ({ navigate }) => navigate('terminal') },
  ];
}

export function searchDashboardCommands(commands: DashboardCommand[], query: string): DashboardCommand[] {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return commands;
  return commands.filter((command) => `${command.id} ${command.label} ${command.scope}`.toLowerCase().includes(normalized));
}
