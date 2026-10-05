import {
  AutomationHubService,
  type AutomationSourceDescriptor,
  type TriggerAutomationResult,
} from '../../../src/application/automation/AutomationHubService.js';

describe('AutomationHubService declared sources', () => {
  const buildDescriptor = (overrides: Partial<AutomationSourceDescriptor> = {}): AutomationSourceDescriptor => ({
    source: 'cron',
    prefix: 'zz_',
    list: jest.fn().mockReturnValue([]),
    trigger: jest.fn().mockResolvedValue({
      id: 'zz_default',
      source: 'cron',
      ok: true,
      output: 'declared source dispatched',
    } as TriggerAutomationResult),
    ...overrides,
  });

  it('declares the built-in sources in registration order', () => {
    const hub = new AutomationHubService();

    expect(hub.listDeclaredSources().map((source) => source.prefix)).toEqual(['bp_', 'cron_', 'rt_']);
  });

  it('routes dispatch through a source declared after construction', async () => {
    const hub = new AutomationHubService();
    const descriptor = buildDescriptor();
    hub.registerSource(descriptor);

    const result = await hub.triggerAutomation('zz_report');

    expect(descriptor.trigger).toHaveBeenCalledWith('report', expect.anything());
    expect(result.ok).toBe(true);
    expect(result.output).toBe('declared source dispatched');
  });

  it('replaces a descriptor when the same prefix is declared again', async () => {
    const hub = new AutomationHubService();
    const original = buildDescriptor();
    const replacement = buildDescriptor({
      trigger: jest.fn().mockResolvedValue({
        id: 'zz_replaced',
        source: 'cron',
        ok: true,
        output: 'replacement dispatched',
      } as TriggerAutomationResult),
    });

    hub.registerSource(original);
    hub.registerSource(replacement);

    const result = await hub.triggerAutomation('zz_report');

    expect(original.trigger).not.toHaveBeenCalled();
    expect(replacement.trigger).toHaveBeenCalledWith('report', expect.anything());
    expect(result.output).toBe('replacement dispatched');
    expect(hub.listDeclaredSources().filter((source) => source.prefix === 'zz_')).toHaveLength(1);
  });

  it('reports every registered prefix for an unknown id', async () => {
    const hub = new AutomationHubService();
    hub.registerSource(buildDescriptor());

    const result = await hub.triggerAutomation('unknown_thing');

    expect(result.ok).toBe(false);
    expect(result.error).toBe(
      'Unknown automation prefix for id "unknown_thing". Supported prefixes: bp_, cron_, rt_, zz_.',
    );
  });

  it('lists automations from a declared source alongside the built-ins', async () => {
    const hub = new AutomationHubService();
    hub.registerSource(buildDescriptor({
      list: jest.fn().mockReturnValue([
        {
          id: 'zz_declared-1',
          rawId: 'declared-1',
          source: 'cron',
          name: 'Declared source automation',
          description: 'A source that joined the hub by declaring itself',
          schedule: '0 8 * * *',
          enabled: true,
        },
      ]),
    }));

    const automations = await hub.listAllAutomations();

    expect(automations.some((entry) => entry.id === 'zz_declared-1')).toBe(true);
    expect(automations.some((entry) => entry.id.startsWith('bp_'))).toBe(true);
  });
});
