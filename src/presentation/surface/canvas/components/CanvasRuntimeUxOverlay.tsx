/**
 * CanvasRuntimeUxOverlay — approved L-series visual layer (Optical Smoked
 * Glass) wired to the headless CanvasRuntimeController. Exports:
 * - CanvasAmbientWaveShader: pure WebGL harmonic wave on #131315 (zero
 *   text/badges; graceful silent fallback where WebGL is unavailable).
 * - CanvasStealthErrorToast: smoked-glass error card — no icon box, no
 *   divider line, no red error box, no numeric console counter.
 * - CanvasInteractiveConsoleDrawer: clean 156px console drawer on the
 *   preview base (#0E0F12 at 95%).
 * - CanvasRuntimeUxOverlay: composer mapping CanvasRuntimeController state
 *   onto the three leaf components.
 *
 * Locale mapping note (approved adaptation): the spec keys
 * `runtimeErrorTitle`/`runtimeErrorSubtitle` map to the existing
 * `CanvasLocaleStrings.previewFailureTitle`/`previewFailureSubtitle`.
 */

import { useEffect, useRef, type ReactElement } from 'react';
import type { CanvasRuntimeController } from '../hooks/useCanvasRuntimeController.js';
import type {
  CanvasConsoleEntry,
  CanvasRuntimeError,
} from '../../../../domain/surface/canvas/infrastructure/telemetry/CanvasRuntimeTelemetryBridge.js';
import type { CanvasLocaleStrings } from '../localeStrings.js';

export interface CanvasRuntimeUxOverlayProps {
  readonly controller: CanvasRuntimeController;
  readonly localeStrings: CanvasLocaleStrings;
}

const VERTEX_SHADER_SRC = `
  attribute vec2 a_position;
  void main() {
    gl_Position = vec4(a_position, 0.0, 1.0);
  }
`;

const FRAGMENT_SHADER_SRC = `
  precision highp float;
  uniform vec2 u_resolution;
  uniform float u_time;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
  }

  void main() {
    vec2 uv = gl_FragCoord.xy / max(u_resolution.xy, vec2(1.0));
    float aspect = u_resolution.x / max(u_resolution.y, 1.0);
    vec2 p = vec2((uv.x - 0.5) * aspect, uv.y - 0.5);
    float t = u_time * 0.55;

    float bend1 = 0.26 * sin(p.y * 1.9 - t * 0.65) + 0.14 * cos(p.x * 1.4 + t * 0.45);
    float phase1 = (p.x * 1.15 - p.y * 0.85) + bend1 - t * 0.75;
    float wave1 = sin(phase1 * 2.3) * 0.5 + 0.5;
    wave1 = pow(smoothstep(0.05, 0.95, wave1), 1.55);

    float phase2 = (p.x * 0.75 + p.y * 1.05) + 0.22 * cos(p.x * 1.6 - t * 0.5) - t * 0.48;
    float wave2 = smoothstep(0.1, 0.9, sin(phase2 * 2.0) * 0.5 + 0.5);

    float vignette = clamp(1.0 - 0.28 * dot(p * 0.75, p * 0.75), 0.0, 1.0);
    float lum = (wave1 * 0.68 + wave2 * 0.32) * vignette;

    vec3 baseDark = vec3(0.075, 0.076, 0.082);
    vec3 midGrey  = vec3(0.195, 0.198, 0.208);
    vec3 softPeak = vec3(0.325, 0.330, 0.342);

    vec3 col = mix(baseDark, midGrey, smoothstep(0.08, 0.65, lum));
    col = mix(col, softPeak, smoothstep(0.45, 0.98, lum) * 0.72);
    col = mix(vec3(0.045, 0.046, 0.05), col, smoothstep(0.0, 0.035, uv.y));
    col += (hash(gl_FragCoord.xy + fract(u_time)) - 0.5) * 0.008;

    gl_FragColor = vec4(col, 1.0);
  }
`;

export function CanvasAmbientWaveShader({
  isActive,
}: {
  readonly isActive: boolean;
}): ReactElement | null {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    // SSR/JSDOM safety: no window (or no RAF) means no animation loop.
    if (typeof window === 'undefined') return;
    if (typeof window.requestAnimationFrame !== 'function') return;
    const canvas = canvasRef.current;
    if (!canvas || !isActive) return;

    let gl: WebGLRenderingContext | null = null;
    try {
      gl = (canvas.getContext('webgl') ||
        canvas.getContext('experimental-webgl')) as WebGLRenderingContext | null;
    } catch {
      gl = null;
    }
    if (!gl) return;

    const compileShader = (type: number, source: string): WebGLShader | null => {
      const shader = gl.createShader(type);
      if (!shader) return null;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      return shader;
    };

    const vs = compileShader(gl.VERTEX_SHADER, VERTEX_SHADER_SRC);
    const fs = compileShader(gl.FRAGMENT_SHADER, FRAGMENT_SHADER_SRC);
    const program = gl.createProgram();
    if (!program || !vs || !fs) return;

    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    gl.useProgram(program);

    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW,
    );

    const posAttr = gl.getAttribLocation(program, 'a_position');
    gl.enableVertexAttribArray(posAttr);
    gl.vertexAttribPointer(posAttr, 2, gl.FLOAT, false, 0, 0);

    const uRes = gl.getUniformLocation(program, 'u_resolution');
    const uTime = gl.getUniformLocation(program, 'u_time');

    let rafId = 0;
    const startTime = performance.now();

    const render = (now: number) => {
      const parent = canvas.parentElement;
      if (parent && parent.clientWidth > 0 && parent.clientHeight > 0) {
        if (canvas.width !== parent.clientWidth || canvas.height !== parent.clientHeight) {
          canvas.width = parent.clientWidth;
          canvas.height = parent.clientHeight;
          gl.viewport(0, 0, canvas.width, canvas.height);
        }
      }
      gl.useProgram(program);
      gl.uniform2f(uRes, canvas.width || 800, canvas.height || 500);
      gl.uniform1f(uTime, (now - startTime) * 0.001);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
      rafId = window.requestAnimationFrame(render);
    };

    rafId = window.requestAnimationFrame(render);
    return () => {
      window.cancelAnimationFrame(rafId);
      // Release WebGL resources eagerly; the context itself is GC'd with the canvas.
      gl.deleteProgram(program);
      gl.deleteBuffer(buffer);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
    };
  }, [isActive]);

  if (!isActive) return null;

  return (
    <div
      data-testid="canvas-ambient-wave-shader"
      className="absolute inset-0 z-30 pointer-events-none overflow-hidden bg-[#131315]"
    >
      <canvas ref={canvasRef} className="w-full h-full block" />
    </div>
  );
}

export function CanvasStealthErrorToast({
  error,
  isHealing,
  isConsoleOpen,
  onFixError,
  onToggleConsole,
  onDismiss,
  localeStrings,
}: {
  readonly error: CanvasRuntimeError | null;
  readonly isHealing: boolean;
  readonly isConsoleOpen: boolean;
  readonly onFixError: () => void;
  readonly onToggleConsole: () => void;
  readonly onDismiss: () => void;
  readonly localeStrings: CanvasLocaleStrings;
}): ReactElement | null {
  if (!error) return null;

  return (
    <div
      role="alert"
      aria-live="polite"
      data-testid="canvas-stealth-error-toast"
      style={{
        background: 'rgba(24, 25, 28, 0.76)',
        backdropFilter: 'blur(28px) saturate(180%)',
        WebkitBackdropFilter: 'blur(28px) saturate(180%)',
        boxShadow:
          '0 20px 48px -12px rgba(0, 0, 0, 0.78), 0 0 0 1px rgba(255, 255, 255, 0.07), inset 0 1px 0 0 rgba(255, 255, 255, 0.11)',
      }}
      className="w-[348px] max-w-[90vw] rounded-[20px] px-5 py-4 text-[#ECEEEF] select-none"
    >
      <div className="flex items-start gap-3">
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          className="text-white/70 shrink-0 mt-[2px]"
        >
          <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.6" />
          <path d="M12 11.5V16" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          <circle cx="12" cy="8.2" r="1" fill="currentColor" />
        </svg>

        <div className="flex-1 min-w-0 pr-2">
          <h4 className="text-[14.5px] font-medium leading-5 text-[#F3F4F6] tracking-[-0.01em]">
            {localeStrings.previewFailureTitle}
          </h4>
          <p className="mt-1 text-[13px] leading-[1.45] text-white/60 font-normal">
            {localeStrings.previewFailureSubtitle}
          </p>
        </div>

        <button
          type="button"
          onClick={onDismiss}
          aria-label={localeStrings.dismissErrorAction}
          data-testid="canvas-toast-dismiss-btn"
          className="p-1 -mr-1.5 -mt-1 rounded-full text-white/40 hover:text-white/90 hover:bg-white/[0.06] transition-colors"
        >
          <svg
            width="15"
            height="15"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
          >
            <path d="M18 6 6 18" />
            <path d="m6 6 12 12" />
          </svg>
        </button>
      </div>

      <div className="mt-3.5 pl-[30px] flex items-center gap-2">
        <button
          type="button"
          disabled={isHealing}
          onClick={onFixError}
          data-testid="canvas-toast-fix-btn"
          className="inline-flex items-center justify-center gap-2 px-3.5 py-1.5 rounded-full text-[13px] font-medium text-white bg-white/[0.11] hover:bg-white/[0.17] active:scale-[0.98] disabled:opacity-60 transition-all"
        >
          {isHealing ? (
            <svg className="w-3.5 h-3.5 animate-spin text-white/80" viewBox="0 0 24 24" fill="none">
              <circle
                cx="12"
                cy="12"
                r="9"
                stroke="currentColor"
                strokeWidth="2"
                strokeOpacity="0.25"
              />
              <path
                d="M21 12a9 9 0 0 0-9-9"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              />
            </svg>
          ) : null}
          <span>{isHealing ? localeStrings.fixingErrorState : localeStrings.fixErrorAction}</span>
        </button>

        <button
          type="button"
          onClick={onToggleConsole}
          data-testid="canvas-toast-console-btn"
          className="inline-flex items-center justify-center px-3 py-1.5 rounded-full text-[13px] font-medium text-white/60 hover:text-white/95 hover:bg-white/[0.06] transition-colors"
        >
          <span>
            {isConsoleOpen ? localeStrings.hideConsoleAction : localeStrings.showConsoleAction}
          </span>
        </button>
      </div>
    </div>
  );
}

/** Timestamp column: epoch numbers render as HH:MM:SS; anything else raw. */
function formatConsoleTimestamp(timestamp: unknown): string {
  if (typeof timestamp === 'number' && Number.isFinite(timestamp)) {
    return new Date(timestamp).toTimeString().slice(0, 8);
  }
  return String(timestamp);
}

export function CanvasInteractiveConsoleDrawer({
  isOpen,
  entries,
  onClose,
  onClear,
  localeStrings,
}: {
  readonly isOpen: boolean;
  readonly entries: readonly CanvasConsoleEntry[];
  readonly onClose: () => void;
  readonly onClear: () => void;
  readonly localeStrings: CanvasLocaleStrings;
}): ReactElement | null {
  if (!isOpen) return null;

  return (
    <div
      data-testid="canvas-telemetry-console-drawer"
      className="relative z-30 h-[156px] border-t border-white/[0.07] bg-[#0E0F12]/95 backdrop-blur-xl flex flex-col overflow-hidden"
    >
      <div className="flex items-center justify-between px-4 py-1.5 border-b border-white/[0.05]">
        <span className="text-[11px] font-medium text-white/45">{localeStrings.consoleTitle}</span>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onClear}
            data-testid="canvas-console-clear-btn"
            className="text-[11px] text-white/45 hover:text-white/85 transition-colors"
          >
            {localeStrings.clearConsoleAction}
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label={localeStrings.dismissErrorAction}
            data-testid="canvas-console-close-btn"
            className="text-white/45 hover:text-white/85 transition-colors text-xs"
          >
            &#x2715;
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-4 py-2 space-y-1.5 font-mono text-[11.5px]">
        {entries.length === 0 ? (
          <div className="text-white/30 select-none">{localeStrings.consoleEmptyState}</div>
        ) : (
          entries.map((entry, idx) => (
            <div key={`${entry.timestamp}-${idx}`} className="flex items-start gap-3 text-white/70">
              <span className="text-white/30 shrink-0 select-none">
                {formatConsoleTimestamp(entry.timestamp)}
              </span>
              <span className="break-all">{entry.message}</span>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

export function CanvasRuntimeUxOverlay({
  controller,
  localeStrings,
}: CanvasRuntimeUxOverlayProps): ReactElement {
  const showWave = controller.isStreaming || controller.isHealing || controller.isCompiling;

  return (
    <>
      <CanvasAmbientWaveShader isActive={showWave} />
      <div className="absolute bottom-5 left-5 z-40">
        <CanvasStealthErrorToast
          error={controller.activeRuntimeError}
          isHealing={controller.isHealing}
          isConsoleOpen={controller.isConsoleOpen}
          onFixError={() => void controller.triggerAutoHeal()}
          onToggleConsole={controller.toggleConsole}
          onDismiss={controller.dismissError}
          localeStrings={localeStrings}
        />
      </div>
      <CanvasInteractiveConsoleDrawer
        isOpen={controller.isConsoleOpen}
        entries={controller.consoleEntries}
        onClose={controller.toggleConsole}
        onClear={controller.clearConsole}
        localeStrings={localeStrings}
      />
    </>
  );
}
