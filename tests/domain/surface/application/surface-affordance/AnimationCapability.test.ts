import {
  resolveSurfaceAnimationCapability,
  resetSurfaceProfileRegistryForTests,
  registerSurfaceProfile,
} from '../../../../../src/domain/surface/application/surface-affordance/index.js';
import { PrismUIChannelDegradationService } from '../../../../../src/domain/surface/application/services/PrismUIChannelDegradationService.js';

describe('Central surface capability system (widget rendering and motion)', () => {
  beforeEach(() => {
    resetSurfaceProfileRegistryForTests();
  });

  it('answers widget rendering and motion from declared affordances, not channel names', () => {
    // Web declares a rich app profile: renders widgets and animates entrances.
    expect(resolveSurfaceAnimationCapability('web').animatedEntrance).toBe(true);
    expect(resolveSurfaceAnimationCapability('web').source).toBe('profile');

    // Telegram declares an interactive chat profile: no widget rendering, no motion.
    expect(resolveSurfaceAnimationCapability('telegram').animatedEntrance).toBe(false);
  });

  it('fails closed for unknown or unregistered channels', () => {
    expect(resolveSurfaceAnimationCapability('brand-new-channel-2049').animatedEntrance).toBe(false);
    expect(resolveSurfaceAnimationCapability(null).animatedEntrance).toBe(false);
    expect(resolveSurfaceAnimationCapability('').animatedEntrance).toBe(false);
  });

  it('lets a future surface opt in by registering a profile', () => {
    registerSurfaceProfile({
      id: 'future-console',
      channel: 'system',
      label: 'Future Console',
      preset: 'rich-app',
    });

    expect(resolveSurfaceAnimationCapability('future-console').animatedEntrance).toBe(true);
    expect(PrismUIChannelDegradationService.getInstance().supportsInteractive('future-console')).toBe(true);
  });

  it('renders widgets on rich app surfaces only', () => {
    const service = PrismUIChannelDegradationService.getInstance();

    expect(service.supportsInteractive('web')).toBe(true);
    expect(service.supportsInteractive('desktop')).toBe(true);
    expect(service.supportsInteractive('telegram')).toBe(false);
    expect(service.supportsInteractive('cli')).toBe(false);
  });
});
