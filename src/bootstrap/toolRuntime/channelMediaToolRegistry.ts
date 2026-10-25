/**
 * Channel & media tool registry - audio, image, video, canvas design and
 * media capture tooling.
 *
 * Category slice of the bootstrapToolRuntime decomposition: image/video
 * generation and analysis, voice mode, TTS/STT backends with provider pack
 * loading, the design studio suite, chart generation, sandbox serving and
 * web capture.
 */

import type { ToolRegistry } from '../../domain/ecosystem/tools/ToolRegistry.js';
import { registerMediaTools } from '../bootstrapToolRuntime.Media.js';

/** Registers the channel/media tool suite. */
export function registerChannelMediaTools(toolRegistry: ToolRegistry): void {
  registerMediaTools(toolRegistry);
}
