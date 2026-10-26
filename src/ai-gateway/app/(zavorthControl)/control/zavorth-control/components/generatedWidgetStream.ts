/** Shared vocabulary and merge rule for generated surfaces arriving over the chat stream. */

export type GeneratedWidgetStreamEvent = {
  widgetId: string;
  mode: 'interactive' | 'text';
  title: string;
  final: boolean;
  html?: string;
  css?: string;
  jsFunctions?: string;
  jsExpressions?: string;
  initialHeight?: number;
  motionToken?: string;
  motionDurationMs?: number;
  motionStaggerMs?: number;
  externalScripts?: readonly string[];
  csp?: {
    connectOrigins?: readonly string[];
    allowedCdns?: readonly string[];
    allowInlineScripts?: boolean;
  };
  text?: string;
  reason?: string;
};

/**
 * Merges a streamed event into the known state of its widget: channels
 * accumulate (a preview carrying only CSS does not erase earlier HTML), and
 * the final event replaces the preview.
 */
export function mergeGeneratedWidgetEvent(
  previous: GeneratedWidgetStreamEvent | undefined,
  next: GeneratedWidgetStreamEvent,
): GeneratedWidgetStreamEvent {
  if (!previous) return next;
  return {
    ...previous,
    ...next,
    html: next.html ?? previous.html,
    css: next.css ?? previous.css,
    jsFunctions: next.jsFunctions ?? previous.jsFunctions,
    jsExpressions: next.jsExpressions ?? previous.jsExpressions,
    initialHeight: next.initialHeight ?? previous.initialHeight,
    motionToken: next.motionToken ?? previous.motionToken,
    motionDurationMs: next.motionDurationMs ?? previous.motionDurationMs,
    motionStaggerMs: next.motionStaggerMs ?? previous.motionStaggerMs,
  };
}
