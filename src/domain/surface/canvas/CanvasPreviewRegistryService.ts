/**
 * CanvasPreviewRegistryService — composition root for the canvas preview
 * adapter registry. Provides a module-level singleton preconfigured with
 * the canonical resolution chain (static markup -> markdown -> dynamic
 * capabilities -> sandbox-runner fallback), mirroring the inline registry
 * block of ZavorthControlCanvasPanel so client surfaces and tests share
 * one governed configuration.
 *
 * The sandbox fallback port POSTs the governed preview-code action to
 * /api/web/canvas/workspace using the exact request/response mapping of
 * the panel's inline port (fetch shape, error/stdout handling and exit
 * codes copied verbatim; requestedBy is the only parameterized field
 * because the panel derives it from the connected user).
 */

// Direct module imports (barrel-avoidance): the domain barrel re-exports
// server-only services (CanvasDynamicLocaleService -> node:fs), which would
// contaminate the client bundle of the Studio panel that consumes this file.
import {
  CanvasPreviewRegistry,
  normalizePreviewLanguageToken,
} from '../../domain/surface/canvas/infrastructure/preview/CanvasPreviewRegistry.js';
import { MarkdownPreviewAdapter } from '../../domain/surface/canvas/infrastructure/preview/adapters/MarkdownPreviewAdapter.js';
import {
  SandboxRunnerPreviewAdapter,
  type ICanvasSandboxRunPort,
} from '../../domain/surface/canvas/infrastructure/preview/adapters/SandboxRunnerPreviewAdapter.js';
import { StaticMarkupPreviewAdapter } from '../../domain/surface/canvas/infrastructure/preview/adapters/StaticMarkupPreviewAdapter.js';
import type { ICanvasPreviewAdapter } from '../../domain/surface/canvas/infrastructure/preview/ICanvasPreviewAdapter.js';

/**
 * Sandbox run port mirroring the panel's inline port verbatim: POSTs
 * preview-code to the governed workspace route and maps the response to
 * the ICanvasSandboxRunPort outcome (ok/stdout/stderr/exitCode).
 */
function createDefaultSandboxRunPort(requestedBy = 'canvas-operator'): ICanvasSandboxRunPort {
  return {
    async run({ code, languageToken }) {
      try {
        const response = await fetch('/api/web/canvas/workspace', {
          method: 'POST',
          headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'preview-code',
            code,
            language: languageToken,
            requestedBy,
          }),
        });
        const payload = (await response.json()) as {
          ok?: boolean;
          result?: {
            status?: string;
            summary?: string;
            details?: string[];
          };
          error?: string;
        };
        if (!response.ok || payload.ok !== true) {
          return {
            ok: false,
            stdout: '',
            stderr: payload.error || payload.result?.summary || 'Sandbox preview blocked.',
            exitCode: 2,
          };
        }
        const details = Array.isArray(payload.result?.details) ? payload.result.details : [];
        return {
          ok: true,
          stdout: [payload.result?.summary, ...details].filter(Boolean).join('\n'),
          stderr: '',
          exitCode: payload.result?.status === 'ready' ? 0 : 2,
        };
      } catch (error: unknown) {
        return {
          ok: false,
          stdout: '',
          stderr: error instanceof Error ? error.message : String(error),
          exitCode: 2,
        };
      }
    },
  };
}

/**
 * Builds a registry with the canonical resolution chain: static markup
 * (html/htm/css/svg/xml), markdown (md/markdown), then the sandbox
 * runner fallback. The sandbox run port is injectable so tests and
 * alternative hosts can substitute a mock or a differently-rooted
 * transport without changing the resolution order.
 */
export function createCanvasPreviewRegistry(
  sandboxRunPort: ICanvasSandboxRunPort = createDefaultSandboxRunPort(),
): CanvasPreviewRegistry {
  const registry = new CanvasPreviewRegistry();
  registry.register(new StaticMarkupPreviewAdapter(['html', 'htm', 'css', 'svg', 'xml']));
  registry.register(new MarkdownPreviewAdapter(['md', 'markdown']));
  registry.registerFallback(new SandboxRunnerPreviewAdapter(sandboxRunPort));
  return registry;
}

let registrySingleton: CanvasPreviewRegistry | null = null;
const capabilityAdapters = new Map<string, ICanvasPreviewAdapter>();

/**
 * Module-level singleton preconfigured with the canonical adapter chain
 * (static markup -> markdown -> registered capabilities -> sandbox
 * fallback).
 */
export function getCanvasPreviewRegistry(): CanvasPreviewRegistry {
  if (!registrySingleton) {
    registrySingleton = createCanvasPreviewRegistry();
  }
  return registrySingleton;
}

/**
 * Registers an additional preview adapter capability onto the singleton.
 * Idempotent by language token: the first registration for a normalized
 * token wins and later registrations for the same token are no-ops.
 * Resolution order is registration order — preconfigured adapters
 * (static markup, markdown) keep priority over capabilities, and the
 * sandbox fallback only resolves when nothing else claims the artifact.
 */
export function registerPreviewAdapterCapability(
  languageToken: string,
  adapter: ICanvasPreviewAdapter,
): void {
  const token = normalizePreviewLanguageToken(languageToken);
  if (!token) return;
  if (capabilityAdapters.has(token)) return;
  capabilityAdapters.set(token, adapter);
  getCanvasPreviewRegistry().register(adapter);
}

/** Resets the singleton and all registered capabilities (test isolation only). */
export function resetCanvasPreviewRegistryForTests(): void {
  registrySingleton = null;
  capabilityAdapters.clear();
}
