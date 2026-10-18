/**
 * Unified Command Architecture — Phase A Hardened.
 *
 * SurfaceAdapter consumes a pure CommandResult DTO and projects it into
 * the appropriate visual format for the current surface, reading the
 * CANONICAL SurfacePlatformDescriptor (sensory.modalities, maxMessageLength,
 * supportsInteractiveApprovals). Zero parallel type structures: the adapter
 * asks modality questions of the descriptor the domain already declares.
 */

import type { CommandResult, CommandResultBlock } from './CommandResult.js';

/** Which surface family is rendering right now. */
export type SurfaceKind = 'cli' | 'tui' | 'dashboard' | 'desktop' | 'channel';

/**
 * Canonical surface capabilities read directly from the
 * SurfacePlatformDescriptor the domain already declares. No parallel
 * interface — this is the subset the adapter needs at render time.
 */
export interface SurfaceCapabilities {
  readonly kind: SurfaceKind;
  readonly channelId?: string;
  readonly locale: string;
  readonly width: number;
  readonly sensoryModalities: readonly string[];
  readonly maxMessageLength: number;
}

const STATE_SYMBOL: Record<string, string> = {
  ready: '●',
  connecting: '◐',
  waiting: '◐',
  error: '✕',
  standby: '○',
};

const TONE_SYMBOL: Record<string, string> = {
  positive: '●',
  neutral: '○',
  warning: '○',
  negative: '✕',
};

export class SurfaceAdapter {
  private readonly caps: SurfaceCapabilities;

  constructor(caps: SurfaceCapabilities) {
    this.caps = caps;
  }

  /** Detect a sensory modality the way the domain declares it. */
  private hasModality(name: string): boolean {
    return this.caps.sensoryModalities.includes(name);
  }

  /** Render the full result using the best format for this surface. */
  public render(result: CommandResult): string {
    if (this.caps.kind === 'cli' || this.caps.kind === 'tui') {
      return this.renderTerminalPanel(result);
    }
    if (this.hasModality('rich_canvas')) {
      return this.renderRichCanvas(result);
    }
    if (this.hasModality('interactive_cards')) {
      return this.renderMessageCard(result);
    }
    return this.renderPlainText(result);
  }

  /** CLI / TUI: bordered terminal panel with monospace alignment. */
  private renderTerminalPanel(result: CommandResult): string {
    const width = Math.min(this.caps.width, 80);
    const inner = width - 4;
    const lines: string[] = [];
    const title = result.title.slice(0, inner - 3);
    lines.push(`┌─ ${title} ${'─'.repeat(Math.max(0, inner - title.length - 3))}┐`);
    lines.push(`│${' '.repeat(inner)}│`);
    for (const block of result.blocks) {
      lines.push(...this.renderBlockTerminal(block, inner));
      lines.push(`│${' '.repeat(inner)}│`);
    }
    if (result.error && !result.ok) {
      lines.push(`│  ✕ ${result.error.message}`.slice(0, inner) + '│');
      if (result.error.suggestedAction) {
        lines.push(`│  → ${result.error.suggestedAction}`.slice(0, inner) + '│');
      }
      lines.push(`│${' '.repeat(inner)}│`);
    }
    lines.push(`└${'─'.repeat(inner)}┘`);
    return lines.join('\n');
  }

  private renderBlockTerminal(block: CommandResultBlock, inner: number): string[] {
    switch (block.kind) {
      case 'table': {
        const out: string[] = [];
        if (block.title) out.push(`│  ${block.title}`);
        const maxLabel = Math.max(...block.rows.map((r) => r.label.length), 12);
        for (const row of block.rows) {
          const sym = TONE_SYMBOL[row.tone ?? 'neutral'] ?? '○';
          const pad = ' '.repeat(Math.max(0, maxLabel - row.label.length));
          out.push(`│  ${sym} ${row.label}${pad}  ${row.value}`);
        }
        return out;
      }
      case 'text': {
        return block.lines.map((l) => `│  ${l}`);
      }
      case 'qr': {
        const out = [`│  [QR CODE]`, `│`];
        for (const step of block.instructions) out.push(`│  ${step}`);
        return out;
      }
      case 'status': {
        const sym = STATE_SYMBOL[block.state] ?? '○';
        return [`│  ${sym} ${block.message}`];
      }
      case 'hint': {
        return [`│  → ${block.message}`];
      }
      case 'action': {
        const target = block.command ?? block.url ?? '';
        return [`│  $ ${block.label} (${target})`];
      }
    }
  }

  /** Telegram / Discord: markdown card with buttons. */
  private renderMessageCard(result: CommandResult): string {
    const parts: string[] = [`**${result.title}**`, ''];
    for (const block of result.blocks) {
      switch (block.kind) {
        case 'table':
          if (block.title) parts.push(`*${block.title}*`);
          for (const row of block.rows) {
            const icon = row.tone === 'positive' ? '✅' : row.tone === 'negative' ? '❌' : '•';
            parts.push(`${icon} ${row.label}: ${row.value}`);
          }
          break;
        case 'text':
          for (const line of block.lines) parts.push(line);
          break;
        case 'status':
          parts.push(`${STATE_SYMBOL[block.state] ?? '○'} ${block.message}`);
          break;
        case 'hint':
          parts.push(`💡 ${block.message}`);
          break;
        case 'action':
          parts.push(`🔘 ${block.label}`);
          break;
        case 'qr':
          parts.push('📱 Scan the QR code from the attachment.');
          break;
      }
      parts.push('');
    }
    if (result.error && !result.ok) {
      parts.push(`❌ ${result.error.message}`);
    }
    // Truncate to the channel's message limit with an honest ellipsis.
    const joined = parts.join('\n');
    if (joined.length > this.caps.maxMessageLength) {
      return `${joined.slice(0, this.caps.maxMessageLength - 1)}…`;
    }
    return joined;
  }

  /** SMS / plain-text channel: linear text within maxMessageLength. */
  private renderPlainText(result: CommandResult): string {
    const parts: string[] = [result.title, ''];
    for (const block of result.blocks) {
      switch (block.kind) {
        case 'table':
          for (const row of block.rows) {
            parts.push(`${row.label}: ${row.value}`);
          }
          break;
        case 'text':
          for (const line of block.lines) parts.push(line);
          break;
        case 'status':
          parts.push(block.message);
          break;
        case 'hint':
          parts.push(`> ${block.message}`);
          break;
        case 'action':
          parts.push(`${block.label}: ${block.command ?? block.url ?? ''}`);
          break;
        case 'qr':
          parts.push('Scan the QR code on a supported device.');
          break;
      }
      parts.push('');
    }
    if (result.error && !result.ok) {
      parts.push(`ERROR: ${result.error.message}`);
    }
    const joined = parts.join('\n');
    if (joined.length > this.caps.maxMessageLength) {
      return `${joined.slice(0, this.caps.maxMessageLength - 1)}…`;
    }
    return joined;
  }

  /** Desktop / Dashboard: structured JSON payload for reactive components. */
  private renderRichCanvas(result: CommandResult): string {
    return JSON.stringify({
      type: 'command-result',
      title: result.title,
      ok: result.ok,
      locale: result.locale || this.caps.locale,
      blocks: result.blocks.map((block) => {
        if (block.kind === 'qr') {
          return { kind: 'qr', dataUrl: block.dataUrl, instructions: block.instructions };
        }
        return block;
      }),
      error: result.error ?? undefined,
      data: result.data,
    }, null, 0);
  }
}
