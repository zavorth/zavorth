/**
 * Unified Command Architecture — Phase A Foundation.
 *
 * SurfaceAdapter consumes a pure CommandResult DTO and renders it into
 * the appropriate visual format for the current surface, driven by the
 * channel's sensory modalities (from SurfacePlatformDescriptor). Handlers
 * never embed formatting; this adapter owns 100% of the presentation.
 */

import type {
  CommandResult,
  CommandResultBlock,
  CommandResultTable,
  CommandResultText,
  CommandResultQrCode,
  CommandResultStatus,
  CommandResultHint,
  CommandResultAction,
} from './CommandResult.js';

/** Modality flags the adapter reads from the surface descriptor. */
export interface SurfaceModality {
  readonly supportsInteractiveCards: boolean;
  readonly supportsTables: boolean;
  readonly supportsQrCodes: boolean;
  readonly maxMessageLength: number;
}

/** Which surface is rendering right now. */
export type SurfaceKind = 'cli' | 'tui' | 'dashboard' | 'desktop' | 'channel';

export interface SurfaceContext {
  readonly kind: SurfaceKind;
  readonly channelId?: string;
  readonly modality: SurfaceModality;
  readonly locale: string;
  readonly width: number;
}

const TONE_SYMBOL: Record<string, string> = {
  positive: '●',
  neutral: '○',
  warning: '○',
  negative: '✕',
};

const STATE_SYMBOL: Record<string, string> = {
  ready: '●',
  connecting: '◐',
  waiting: '◐',
  error: '✕',
  standby: '○',
};

/**
 * Renders a CommandResult into the appropriate text output for the
 * current surface. Phase A implements the CLI/Terminal renderer; the
 * interface is designed so Telegram cards, dashboard cards, and desktop
 * panels can be added as additional renderers without changing handlers.
 */
export class SurfaceAdapter {
  private readonly context: SurfaceContext;

  constructor(context: SurfaceContext) {
    this.context = context;
  }

  /** Render the full result into a display string for the surface. */
  public render(result: CommandResult): string {
    const lines: string[] = [];
    const width = Math.min(this.context.width, 80);
    const inner = width - 4;

    lines.push(`┌─ ${result.title} ${'─'.repeat(Math.max(0, inner - result.title.length - 3))}┐`);
    lines.push(`│${' '.repeat(inner)}│`);

    for (const block of result.blocks) {
      lines.push(...this.renderBlock(block));
      lines.push(`│${' '.repeat(inner)}│`);
    }

    if (result.error && !result.ok) {
      lines.push(`│  ✕ ${result.error.message}${' '.repeat(Math.max(0, inner - 3 - result.error.message.length))}│`);
      if (result.error.suggestedAction) {
        lines.push(`│  → ${result.error.suggestedAction}${' '.repeat(Math.max(0, inner - 3 - result.error.suggestedAction.length))}│`);
      }
      lines.push(`│${' '.repeat(inner)}│`);
    }

    lines.push(`└${'─'.repeat(inner)}┘`);
    return lines.join('\n');
  }

  private renderBlock(block: CommandResultBlock): string[] {
    switch (block.kind) {
      case 'table': return this.renderTable(block);
      case 'text': return this.renderText(block);
      case 'qr': return this.renderQr(block);
      case 'status': return this.renderStatus(block);
      case 'hint': return this.renderHint(block);
      case 'action': return this.renderAction(block);
    }
  }

  private renderTable(block: CommandResultTable): string[] {
    const lines: string[] = [];
    if (block.title) {
      lines.push(`│  ${block.title}`);
      lines.push(`│`);
    }
    const maxLabel = Math.max(...block.rows.map((r) => r.label.length), 12);
    for (const row of block.rows) {
      const symbol = TONE_SYMBOL[row.tone ?? 'neutral'] ?? '○';
      const padding = ' '.repeat(Math.max(0, maxLabel - row.label.length));
      lines.push(`│  ${symbol} ${row.label}${padding}  ${row.value}`);
    }
    return lines;
  }

  private renderText(block: CommandResultText): string[] {
    const lines: string[] = [];
    if (block.title) {
      lines.push(`│  ${block.title}`);
      lines.push(`│`);
    }
    for (const line of block.lines) {
      lines.push(`│  ${line}`);
    }
    return lines;
  }

  private renderQr(block: CommandResultQrCode): string[] {
    const lines: string[] = [];
    lines.push(`│  [QR CODE]`);
    lines.push(`│`);
    for (const step of block.instructions) {
      lines.push(`│  ${step}`);
    }
    return lines;
  }

  private renderStatus(block: CommandResultStatus): string[] {
    const symbol = STATE_SYMBOL[block.state] ?? '○';
    return [`│  ${symbol} ${block.message}`];
  }

  private renderHint(block: CommandResultHint): string[] {
    return [`│  → ${block.message}`];
  }

  private renderAction(block: CommandResultAction): string[] {
    const target = block.command ?? block.url ?? '';
    return [`│  $ ${block.label} (${target})`];
  }
}
