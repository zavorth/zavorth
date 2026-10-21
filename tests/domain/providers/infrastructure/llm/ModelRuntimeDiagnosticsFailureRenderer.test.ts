import { describe, it, expect } from '@jest/globals';

import {
  ModelRuntimeDiagnosticsService,
  type ModelRuntimeFailureRenderer,
} from '../../../../../src/domain/providers/infrastructure/llm/ModelRuntimeDiagnosticsService.js';

/**
 * Phase U5: the diagnostics service renders failures through an injected
 * port, so the doctor explains a failure through the unified failure
 * presentation instead of exposing the raw diagnostic shape.
 */
describe('ModelRuntimeDiagnosticsService — failure renderer port (phase U5)', () => {
  it('uses the injected renderer for an unresolvable route', () => {
    const rendered: string[] = [];
    const failureRenderer: ModelRuntimeFailureRenderer = (failure) => {
      rendered.push(failure.failureClass);
      return ['  unified explanation line'];
    };

    const service = new ModelRuntimeDiagnosticsService({
      failureRenderer,
      engine: {
        resolveRoute: () => {
          throw new Error('route unavailable');
        },
        listContextPressureSnapshots: () => [],
      } as never,
    });

    const text = service.renderText();

    expect(text).toContain('unified explanation line');
    expect(text).not.toContain('unavailable (');
    expect(rendered.length).toBe(1);
  });

  it('falls back to the technical diagnostic when no renderer is injected', () => {
    const service = new ModelRuntimeDiagnosticsService({
      engine: {
        resolveRoute: () => {
          throw new Error('route unavailable');
        },
        listContextPressureSnapshots: () => [],
      } as never,
    });

    const text = service.renderText();

    expect(text).toContain('unavailable (');
  });
});
