import { PrismTemplateRegistrationService } from '../../../../../src/domain/surface/application/services/PrismTemplateRegistrationService.js';
import type { PrismTemplateModSource } from '../../../../../src/domain/surface/application/services/PrismTemplateRegistrationService.js';

const declaration = {
  id: 'status-strip',
  name: 'Status Strip',
  description: 'Compact row of status pills.',
  category: 'metric',
  supportedChannels: ['web', 'cli'],
  fields: [
    { key: 'items', label: 'Items', type: 'string', list: true },
  ],
  bodyHtml: '<div>{{#each items}}<span>{{items}}</span>{{/each}}</div>',
};

describe('PrismTemplateRegistrationService', () => {
  let service: PrismTemplateRegistrationService;
  let mods: PrismTemplateModSource[];

  beforeEach(() => {
    PrismTemplateRegistrationService.resetInstance();
    mods = [];
    service = PrismTemplateRegistrationService.getInstance();
    service.attachModsProvider(() => mods);
  });

  afterEach(() => {
    service.unregisterMod('demo');
    PrismTemplateRegistrationService.resetInstance();
  });

  it('registers a mod declaration under the mod namespace', () => {
    mods = [{ id: 'demo', enabled: true, prismTemplates: [declaration] }];

    const result = service.sync();

    expect(result.registered).toEqual(['mod.demo.status-strip']);
    expect(service.listDynamicTemplateIds()).toEqual(['mod.demo.status-strip']);
  });

  it('refuses an invalid declaration without blocking the runtime', () => {
    mods = [
      { id: 'demo', enabled: true, prismTemplates: [{ id: 'BAD ID', name: 'Broken' }] },
    ];

    const result = service.sync();

    expect(result.registered).toEqual([]);
    expect(result.rejected).toHaveLength(1);
    expect(result.rejected[0]?.errors.length).toBeGreaterThan(0);
    expect(service.listDynamicTemplateIds()).toEqual([]);
  });

  it('unregisters templates when the owning mod is disabled', () => {
    mods = [{ id: 'demo', enabled: true, prismTemplates: [declaration] }];
    service.sync();

    mods = [{ id: 'demo', enabled: false, prismTemplates: [declaration] }];
    const result = service.sync();

    expect(result.removed).toEqual(['mod.demo.status-strip']);
    expect(service.listDynamicTemplateIds()).toEqual([]);
  });

  it('unregisters templates when the owning mod disappears', () => {
    mods = [{ id: 'demo', enabled: true, prismTemplates: [declaration] }];
    service.sync();

    mods = [];
    const result = service.sync();

    expect(result.removed).toEqual(['mod.demo.status-strip']);
  });

  it('keeps registrations in sync when a declaration is edited', () => {
    mods = [{ id: 'demo', enabled: true, prismTemplates: [declaration] }];
    service.sync();

    const edited = { ...declaration, name: 'Status Strip v2' };
    mods = [{ id: 'demo', enabled: true, prismTemplates: [edited] }];
    const result = service.sync();

    expect(result.registered).toEqual(['mod.demo.status-strip']);
    expect(result.removed).toEqual([]);
  });

  it('refuses registration when no mod source is attached', () => {
    PrismTemplateRegistrationService.resetInstance();
    const detached = PrismTemplateRegistrationService.getInstance();

    const result = detached.sync();

    expect(result.registered).toEqual([]);
  });
});
