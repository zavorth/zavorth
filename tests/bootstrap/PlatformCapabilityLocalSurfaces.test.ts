import { PlatformCapabilityService } from '../../src/domain/ecosystem/application/PlatformCapabilityService.js';

describe('PlatformCapabilityService local surfaces', () => {
  it('always reports in-process surfaces as ready without credentials', () => {
    const service = new PlatformCapabilityService();
    const surfaces = service.getLocalSurfaceCapabilities();
    const names = surfaces.map((entry) => entry.surface).sort();
    expect(names).toEqual(['api', 'cli', 'web']);
    for (const entry of surfaces) {
      expect(entry.readiness).toBe('ready');
      expect(entry.transport).toBe('in-process');
    }
  });
});
