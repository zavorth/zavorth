/**
 * HTML widget sandbox adapter — the implementation of the widget sandbox port.
 *
 * Builds the sandboxed document from a widget specification plus a CSP policy,
 * sharing the exact same pure builder the browser uses, so what the engine
 * declares is what any surface paints. The adapter carries no runtime
 * dependencies: it is usable from the engine, exports, and tests alike.
 */

import type {
  IWidgetSandboxPort,
  WidgetCspPolicy,
  WidgetSpecification,
} from '../../contracts/DynamicWidgetContract.js';
import {
  buildGeneratedWidgetFrame,
  GENERATED_WIDGET_FRAME_CONTRACT_VERSION,
} from '../../../../contracts/surface/GeneratedWidgetFrame.js';

export interface HtmlWidgetSandboxOptions {
  /** Motion token declared for the surface, from the universal vocabulary. */
  readonly motionToken?: string;
  readonly motionDurationMs?: number;
  readonly motionStaggerMs?: number;
  readonly externalScripts?: readonly string[];
}

export class HtmlWidgetSandboxAdapter implements IWidgetSandboxPort {
  public constructor(private readonly options: HtmlWidgetSandboxOptions = {}) {}

  public buildSandboxedFrame(spec: WidgetSpecification, policy: WidgetCspPolicy): string {
    return buildGeneratedWidgetFrame({
      title: spec.title,
      html: spec.code,
      motionToken: this.options.motionToken ?? 'none',
      motionDurationMs: this.options.motionDurationMs,
      motionStaggerMs: this.options.motionStaggerMs,
      externalScripts: this.options.externalScripts,
      csp: policy,
    });
  }

  public get contractVersion(): string {
    return GENERATED_WIDGET_FRAME_CONTRACT_VERSION;
  }
}
