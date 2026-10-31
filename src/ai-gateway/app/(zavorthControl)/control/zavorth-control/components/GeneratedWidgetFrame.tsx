import React, { useMemo, useState, useEffect } from 'react';
import { buildGeneratedWidgetFrame } from '../../../../../../contracts/surface/GeneratedWidgetFrame.js';
import type { GeneratedWidgetStreamEvent } from './generatedWidgetStream.js';

const DEFAULT_HEIGHT = 320;

export interface GeneratedWidgetFrameProps {
  widget: GeneratedWidgetStreamEvent;
  onPrompt?: (text: string) => void;
  onAction?: (action: string, payload: unknown) => void;
}

/**
 * Paints one generated surface: the sandboxed frame for interactive surfaces,
 * the degraded text form for the rest. Motion and capability are already
 * decided by the engine, so this component only renders what it is handed.
 */
export function GeneratedWidgetFrame({
  widget,
  onPrompt,
  onAction,
}: GeneratedWidgetFrameProps): React.ReactElement {
  const [height, setHeight] = useState<number>(widget.initialHeight ?? DEFAULT_HEIGHT);

  const frame = useMemo(
    () =>
      buildGeneratedWidgetFrame({
        title: widget.title,
        html: widget.html ?? '',
        css: widget.css,
        jsFunctions: widget.jsFunctions,
        jsExpressions: widget.jsExpressions,
        initialHeight: widget.initialHeight ?? DEFAULT_HEIGHT,
        motionToken: widget.motionToken ?? 'none',
        motionDurationMs: widget.motionDurationMs,
        motionStaggerMs: widget.motionStaggerMs,
        externalScripts: widget.externalScripts,
        csp: widget.csp
          ? {
              connectOrigins: widget.csp.connectOrigins ?? [],
              allowedCdns: widget.csp.allowedCdns ?? [],
              allowInlineScripts: widget.csp.allowInlineScripts ?? false,
            }
          : undefined,
      }),
    [widget],
  );

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      const data = event.data;
      if (!data || typeof data !== 'object') return;

      // 1. Dynamic content height auto-resize
      if (data.type === 'zavorth:widget-size' && typeof data.height === 'number') {
        const nextH = Math.min(Math.max(data.height, 60), 4000);
        setHeight(nextH);
      }

      // 2. Intent dispatch back to chat composer
      if (data.type === 'zavorth:prompt' && typeof data.text === 'string') {
        onPrompt?.(data.text);
      } else if (data.channel === 'zavorth.prism.state' && data.type === 'prompt' && typeof data.text === 'string') {
        onPrompt?.(data.text);
      } else if (data.channel === 'zavorth.prism.state' && data.type === 'action' && typeof data.action === 'string') {
        onAction?.(data.action, data.payload);
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [onPrompt, onAction]);

  if (widget.mode === 'text') {
    return (
      <div className="zv-generated-widget zv-generated-widget--text">
        <div className="zv-generated-widget__title">{widget.title}</div>
        <pre className="zv-generated-widget__text">{widget.text ?? ''}</pre>
        {widget.reason ? (
          <div className="zv-generated-widget__reason">{widget.reason}</div>
        ) : null}
      </div>
    );
  }

  return (
    <div className="zv-generated-widget">
      <div className="zv-generated-widget__title">{widget.title}</div>
      <iframe
        className="zv-generated-widget__frame"
        title={widget.title}
        sandbox="allow-scripts allow-popups allow-forms"
        referrerPolicy="no-referrer"
        srcDoc={frame}
        style={{ height: `${height}px` }}
      />
    </div>
  );
}
