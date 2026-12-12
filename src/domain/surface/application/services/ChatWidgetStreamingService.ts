import vm from 'node:vm';
import { logger } from '../../../../logger.js';
import type { AgentRunRuntimeEventBus } from '../../../execution/infrastructure/agent/AgentRunServiceRuntimeContracts.js';

export type WidgetStreamChannel =
  | 'motion'
  | 'initialHeight'
  | 'placeholderMessages'
  | 'css'
  | 'html'
  | 'jsFunctions'
  | 'jsExpressions';

export const WIDGET_STREAM_CHANNELS: readonly WidgetStreamChannel[] = [
  'motion',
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
  /** True while the model is still writing (live preview); absent means the final payload. */
  readonly progressive?: boolean;
  /** Resolved motion intent, announced before anything is painted. */
  readonly motion?: Record<string, unknown>;
  readonly initialHeight?: number;
  readonly placeholderMessages?: readonly string[];
  readonly css?: string;
  readonly html?: string;
  readonly jsFunctions?: string;
  readonly jsExpressions?: string;
  readonly report?: unknown;
}

export class ChatWidgetStreamingService {
  private static instance: ChatWidgetStreamingService | null = null;

  public constructor(private readonly eventBus: AgentRunRuntimeEventBus | null = null) {}

  /**
   * @deprecated Prefer resolving ChatWidgetStreamingService via ServiceRegistry or direct constructor injection.
   */
  public static getInstance(eventBus?: AgentRunRuntimeEventBus): ChatWidgetStreamingService {
    if (!ChatWidgetStreamingService.instance) {
      ChatWidgetStreamingService.instance = new ChatWidgetStreamingService(eventBus ?? null);
    }
    return ChatWidgetStreamingService.instance;
  }

  /**
   * Decomposes raw markup into ordered streaming channels without fragile regex heuristics.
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

    // Partition scripts: declarations vs top-level execution preserving complete AST block structure
    for (const script of scripts) {
      const statements = this.extractTopLevelStatements(script);
      const fnStatements: string[] = [];
      const exprStatements: string[] = [];

      for (const stmt of statements) {
        const trimmed = stmt.trim();
        if (!trimmed) continue;

        try {
          new vm.Script(trimmed, { filename: 'statement-check.js' });
        } catch {
          // If statement-level validation fails in isolation, retain the whole script once and stop splitting it
          jsFunctions += (jsFunctions ? '\n' : '') + script;
          fnStatements.length = 0;
          exprStatements.length = 0;
          break;
        }

        const isDeclaration =
          trimmed.startsWith('function ') ||
          trimmed.startsWith('async function ') ||
          trimmed.startsWith('const ') ||
          trimmed.startsWith('let ') ||
          trimmed.startsWith('var ') ||
          trimmed.startsWith('class ');

        if (isDeclaration) {
          fnStatements.push(stmt);
        } else {
          exprStatements.push(stmt);
        }
      }

      if (fnStatements.length > 0) {
        jsFunctions += (jsFunctions ? '\n' : '') + fnStatements.join('\n');
      }
      if (exprStatements.length > 0) {
        jsExpressions += (jsExpressions ? '\n' : '') + exprStatements.join('\n');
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
   * Splits top-level JavaScript statements while preserving block structure,
   * strings, comments, closures, and nested braces.
   */
  public extractTopLevelStatements(code: string): string[] {
    const statements: string[] = [];
    let current = '';
    let braceDepth = 0;
    let parenDepth = 0;
    let bracketDepth = 0;
    let inString: "'" | '"' | '`' | null = null;
    let inLineComment = false;
    let inBlockComment = false;
    let isEscaped = false;

    for (let i = 0; i < code.length; i++) {
      const char = code[i];
      const nextChar = i + 1 < code.length ? code[i + 1] : '';

      if (inLineComment) {
        current += char;
        if (char === '\n') {
          inLineComment = false;
        }
        continue;
      }

      if (inBlockComment) {
        current += char;
        if (char === '*' && nextChar === '/') {
          current += '/';
          i++;
          inBlockComment = false;
        }
        continue;
      }

      if (inString !== null) {
        current += char;
        if (isEscaped) {
          isEscaped = false;
        } else if (char === '\\') {
          isEscaped = true;
        } else if (char === inString) {
          inString = null;
        }
        continue;
      }

      if (char === '/' && nextChar === '/') {
        inLineComment = true;
        current += '//';
        i++;
        continue;
      }
      if (char === '/' && nextChar === '*') {
        inBlockComment = true;
        current += '/*';
        i++;
        continue;
      }

      if (char === "'" || char === '"' || char === '`') {
        inString = char;
        current += char;
        continue;
      }

      if (char === '{') {
        braceDepth++;
        current += char;
        continue;
      }
      if (char === '}') {
        if (braceDepth > 0) braceDepth--;
        current += char;
        if (braceDepth === 0 && parenDepth === 0 && bracketDepth === 0) {
          const rest = code.slice(i + 1).trimStart();
          if (
            !rest.startsWith('else') &&
            !rest.startsWith('catch') &&
            !rest.startsWith('finally') &&
            !rest.startsWith('while')
          ) {
            if (rest.startsWith(';')) {
              current += ';';
              i += code.slice(i + 1).indexOf(';') + 1;
            }
            if (current.trim().length > 0) {
              statements.push(current.trim());
              current = '';
            }
          }
        }
        continue;
      }

      if (char === '(') {
        parenDepth++;
        current += char;
        continue;
      }
      if (char === ')') {
        if (parenDepth > 0) parenDepth--;
        current += char;
        continue;
      }
      if (char === '[') {
        bracketDepth++;
        current += char;
        continue;
      }
      if (char === ']') {
        if (bracketDepth > 0) bracketDepth--;
        current += char;
        continue;
      }

      if (char === ';' && braceDepth === 0 && parenDepth === 0 && bracketDepth === 0) {
        current += char;
        if (current.trim().length > 0) {
          statements.push(current.trim());
          current = '';
        }
        continue;
      }

      current += char;
    }

    if (current.trim().length > 0) {
      statements.push(current.trim());
    }

    return statements;
  }

  /**
   * Constructs ordered stream chunks respecting the canonical channel order:
   * initialHeight -> placeholderMessages -> css -> html -> jsFunctions -> jsExpressions
   */
  public buildOrderedChunks(payload: WidgetStreamPayload): WidgetStreamChunk[] {
    const chunks: WidgetStreamChunk[] = [];
    let seq = 0;
    const now = Date.now();

    // 1. motion intent (announced first, so the renderer knows how the rest arrives)
    if (payload.motion) {
      chunks.push({
        widgetId: payload.widgetId,
        sequence: seq++,
        channel: 'motion',
        content: payload.motion,
        timestamp: now,
      });
    }

    // 2. initialHeight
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
   * If an event bus was provided via IoC constructor injection, payload can be passed directly.
   */
  public async emitStream(
    busOrPayload: AgentRunRuntimeEventBus | WidgetStreamPayload,
    maybePayload?: WidgetStreamPayload,
  ): Promise<void> {
    const bus = maybePayload ? (busOrPayload as AgentRunRuntimeEventBus) : this.eventBus;
    const payload = maybePayload ?? (busOrPayload as WidgetStreamPayload);

    if (!bus) {
      logger.warn('[ChatWidgetStreamingService] emitStream called without an event bus available', {
        widgetId: payload?.widgetId,
      });
      return;
    }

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
   * Verifies that an array of chunks satisfies the canonical channel ordering.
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
