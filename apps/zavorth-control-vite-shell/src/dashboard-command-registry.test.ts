import { describe, expect, it, vi } from 'vitest';
import { createDashboardCommandRegistry, searchDashboardCommands } from './dashboard-command-registry';

describe('dashboard command registry', () => {
  it('searches and executes typed navigation commands', () => {
    const navigate = vi.fn();
    const command = searchDashboardCommands(createDashboardCommandRegistry(), 'scheduled work')[0];
    command?.execute({ navigate, openPalette: vi.fn(), showNotice: vi.fn() });
    expect(navigate).toHaveBeenCalledWith('cron');
  });
});
