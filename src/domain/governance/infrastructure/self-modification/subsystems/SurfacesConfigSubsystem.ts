import type {
  SelfConfigDescription,
  SelfConfigSubsystem,
  SelfConfigValidation,
} from '../../../../../contracts/selfconfig/SelfConfigSubsystemContract.js';
import {
  getSurfacePreferences,
  setPrismUiEnabled,
} from '../../../../surface/application/services/SurfacePreferencesStore.js';

export class SurfacesConfigSubsystem implements SelfConfigSubsystem {
  public readonly id = 'surfaces';
  public readonly sensitivity = 'normal' as const;

  public describe(): SelfConfigDescription {
    const prefs = getSurfacePreferences();
    return {
      summary: `Controls interactive chat surface preferences (PrismUI rich widgets currently ${
        prefs.prismUiEnabled ? 'enabled' : 'disabled'
      }).`,
      state: {
        prismUiEnabled: prefs.prismUiEnabled,
        updatedAt: prefs.updatedAt,
      },
      changeSchema: {
        type: 'object',
        required: ['action'],
        properties: {
          action: {
            type: 'string',
            enum: ['set_prism_ui', 'reset'],
            description:
              'Use "set_prism_ui" with "enabled: true | false" to toggle PrismUI rich interactive widgets and save tokens when the user prefers text-only responses.',
          },
          enabled: {
            type: 'boolean',
            description: 'Whether PrismUI interactive visual widgets are enabled.',
          },
        },
      },
    };
  }

  public validate(change: Record<string, unknown>): SelfConfigValidation {
    const action = change.action;
    if (typeof action !== 'string') {
      return { ok: false, errors: ['Missing required string property "action"'] };
    }
    if (action === 'reset') {
      return { ok: true };
    }
    if (action === 'set_prism_ui') {
      if (typeof change.enabled !== 'boolean') {
        return { ok: false, errors: ['Property "enabled" must be a boolean for "set_prism_ui"'] };
      }
      return { ok: true };
    }
    return { ok: false, errors: [`Unsupported action "${action}". Allowed: set_prism_ui, reset`] };
  }

  public apply(change: Record<string, unknown>): Record<string, unknown> {
    const validation = this.validate(change);
    if (!validation.ok) {
      throw new Error(`Invalid change for subsystem "${this.id}": ${validation.errors.join(', ')}`);
    }
    const action = change.action as string;
    if (action === 'reset') {
      const nextState = setPrismUiEnabled(true);
      return { success: true, action: 'reset', ...nextState };
    }
    const nextState = setPrismUiEnabled(change.enabled as boolean);
    return { success: true, action: 'set_prism_ui', ...nextState };
  }

  public snapshot(): Record<string, unknown> {
    const current = getSurfacePreferences();
    return { prismUiEnabled: current.prismUiEnabled };
  }

  public restore(snapshot: Record<string, unknown>): void {
    if (typeof snapshot.prismUiEnabled === 'boolean') {
      setPrismUiEnabled(snapshot.prismUiEnabled);
    }
  }
}
