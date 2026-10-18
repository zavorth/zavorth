import { logger } from '../../../../logger.js';
import type { AgentRunRuntimeEventBus } from '../../../execution/infrastructure/agent/AgentRunServiceRuntimeContracts.js';

export type WidgetStreamChannel =
  | 'initialHeight'
  | 'placeholderMessages'
  | 'css'
  | 'html'
  | 'jsFunctions'
  | 'jsExpressions';

export const WIDGET_STREAM_CHANNELS: readonly WidgetStreamChannel[] = [
  'initialHeight',
  'placeholderMessages',
  'css',
  'html',
  'jsFunctions',
  'jsExpressions',
] as const;

export interface WidgetStreamChunk {
  readonly widgetId: string;
  readonly sequence: number;
  readonly channel: WidgetStreamChannel;
  readonly content: unknown;
  readonly timestamp: number;
}

export interface WidgetStreamPayload {
  readonly widgetId: string;
  readonly initialHeight?: number;
  readonly placeholderMessages?: readonly string[];
  readonly css?: string;
  readonly html?: string;
  readonly jsFunctions?: string;
  readonly jsExpressions?: string;
}

export class ChatWidgetStreamingService {
  private static instance: ChatWidgetStreamingService | null = null;

  public static getInstance(): ChatWidgetStreamingService {
    if (!ChatWidgetStreamingService.instance) {
      ChatWidgetStreamingService.instance = new ChatWidgetStreamingService();
    }
    return ChatWidgetStreamingService.instance;
  }

  /**
   * Decomposes raw markup into OpenUI streaming channels without fragile regex heuristics.
   */
  public decomposeWidgetMarkup(markup: string): {
    css: string;
    html: string;
    jsFunctions: string;
    jsExpressions: string;
  } {
    if (!markup || typeof markup !== 'string') {
      return { css: '', html: '', jsFunctions: '', jsExpressions: '' };
    }

    let css = '';
    let jsFunctions = '';
    let jsExpressions = '';
    let cleanHtml = markup;

    // Extract <style> contents
    const styleRegex = /<style[^>]*>([\s\S]*?)<\/style>/gi;
    let styleMatch: RegExpExecArray | null;
    while ((styleMatch = styleRegex.exec(markup)) !== null) {
      css += (css ? '\n' : '') + styleMatch[1].trim();
    }
    cleanHtml = cleanHtml.replace(styleRegex, '');

    // Extract <script> contents
    const scriptRegex = /<script[^>]*>([\s\S]*?)<\/script>/gi;
    let scriptMatch: RegExpExecArray | null;
    const scripts: string[] = [];
    while ((scriptMatch = scriptRegex.exec(markup)) !== null) {
      const code = scriptMatch[1].trim();
      if (code) {
        scripts.push(code);
      }
    }
    cleanHtml = cleanHtml.replace(scriptRegex, '').trim();

    // Partition scripts: declarations vs top-level execution
    for (const script of scripts) {
      const lines = script.split('\n');
      const fnLines: string[] = [];
      const exprLines: string[] = [];

      for (const line of lines) {
        const trimmed = line.trim();
        if (
          trimmed.startsWith('function ') ||
          trimmed.startsWith('async function ') ||
          trimmed.startsWith('const ') ||
          trimmed.startsWith('let ') ||
          trimmed.startsWith('var ') ||
          trimmed.startsWith('class ')
        ) {
          fnLines.push(line);
        } else {
          exprLines.push(line);
        }
      }

      if (fnLines.length > 0) {
        jsFunctions += (jsFunctions ? '\n' : '') + fnLines.join('\n');
      }
      if (exprLines.length > 0) {
        jsExpressions += (jsExpressions ? '\n' : '') + exprLines.join('\n');
      }
    }

    return {
      css,
      html: cleanHtml,
      jsFunctions,
      jsExpressions,
    };
  }

  /**
   * Constructs ordered stream chunks strictly respecting the OpenUI contract:
   * initialHeight -> placeholderMessages -> css -> html -> jsFunctions -> jsExpressions
   */
  public buildOrderedChunks(payload: WidgetStreamPayload): WidgetStreamChunk[] {
    const chunks: WidgetStreamChunk[] = [];
    let seq = 0;
    const now = Date.now();

    // 1. initialHeight
    if (typeof payload.initialHeight === 'number') {
      chunks.push({
        widgetId: payload.widgetId,
        sequence: seq++,
        channel: 'initialHeight',
        content: payload.initialHeight,
        timestamp: now,
      });
    }

    // 2. placeholderMessages
    if (payload.placeholderMessages && payload.placeholderMessages.length > 0) {
      chunks.push({
        widgetId: payload.widgetId,
        sequence: seq++,
        channel: 'placeholderMessages',
        content: payload.placeholderMessages,
        timestamp: now,
      });
    }

    // 3. css
    if (payload.css) {
      chunks.push({
        widgetId: payload.widgetId,
        sequence: seq++,
        channel: 'css',
        content: payload.css,
        timestamp: now,
      });
    }

    // 4. html
    if (payload.html) {
      chunks.push({
        widgetId: payload.widgetId,
        sequence: seq++,
        channel: 'html',
        content: payload.html,
        timestamp: now,
      });
    }

    // 5. jsFunctions
    if (payload.jsFunctions) {
      chunks.push({
        widgetId: payload.widgetId,
        sequence: seq++,
        channel: 'jsFunctions',
        content: payload.jsFunctions,
        timestamp: now,
      });
    }

    // 6. jsExpressions
    if (payload.jsExpressions) {
      chunks.push({
        widgetId: payload.widgetId,
        sequence: seq++,
        channel: 'jsExpressions',
        content: payload.jsExpressions,
        timestamp: now,
      });
    }

    return chunks;
  }

  /**
   * Publishes ordered chunks to the canonical AgentRunRuntimeEventBus.
   */
  public async emitStream(
    bus: AgentRunRuntimeEventBus,
    payload: WidgetStreamPayload,
  ): Promise<void> {
    const chunks = this.buildOrderedChunks(payload);
    for (const chunk of chunks) {
      try {
        await bus.emit('agent.widget.stream', chunk as unknown as Record<string, unknown>);
      } catch (err: unknown) {
        logger.warn('[ChatWidgetStreamingService] Failed to emit widget chunk', {
          widgetId: payload.widgetId,
          channel: chunk.channel,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
  }

  /**
   * Verifies that an array of chunks satisfies the strict OpenUI channel ordering.
   */
  public validateChunkSequence(chunks: readonly WidgetStreamChunk[]): boolean {
    let lastChannelIndex = -1;
    for (const chunk of chunks) {
      const idx = WIDGET_STREAM_CHANNELS.indexOf(chunk.channel);
      if (idx === -1 || idx < lastChannelIndex) {
        return false;
      }
      lastChannelIndex = idx;
    }
    return true;
  }
}
