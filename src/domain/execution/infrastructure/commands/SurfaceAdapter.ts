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

  /** CLI / TUI: bordered terminal panel that fits the surface width. */
  private renderTerminalPanel(result: CommandResult): string {
    const width = Math.min(this.caps.width, 80);
    const inner = width - 2;
    const lines: string[] = [];
    const title = result.title.slice(0, inner - 4);
    lines.push(`┌─ ${title} ${'─'.repeat(Math.max(0, inner - title.length - 3))}┐`);
    lines.push(this.panelRow(inner, ''));
    for (const block of result.blocks) {
      lines.push(...this.renderBlockTerminal(block, inner));
      lines.push(this.panelRow(inner, ''));
    }
    if (result.error && !result.ok) {
      lines.push(this.panelRow(inner, `  ✕ ${result.error.message}`));
      if (result.error.suggestedAction) {
        lines.push(this.panelRow(inner, `  → ${result.error.suggestedAction}`));
      }
      lines.push(this.panelRow(inner, ''));
    }
    lines.push(`└${'─'.repeat(inner)}┘`);
    return lines.join('\n');
  }

  /** One content row of the panel, always closed with the right border. */
  private panelRow(inner: number, content: string): string {
    const safe = content.slice(0, inner);
    return `│${safe}${' '.repeat(Math.max(0, inner - safe.length))}│`;
  }

  private renderBlockTerminal(block: CommandResultBlock, inner: number): string[] {
    switch (block.kind) {
      case 'table': {
        const out: string[] = [];
        if (block.title) out.push(this.panelRow(inner, `  ${block.title}`));
        const maxLabel = Math.max(...block.rows.map((r) => r.label.length), 12);
        for (const row of block.rows) {
          const sym = TONE_SYMBOL[row.tone ?? 'neutral'] ?? '○';
          const pad = ' '.repeat(Math.max(0, maxLabel - row.label.length));
          out.push(this.panelRow(inner, `  ${sym} ${row.label}${pad}  ${row.value}`));
        }
        return out;
      }
      case 'text': {
        return block.lines.map((line) => this.panelRow(inner, `  ${line}`));
      }
      case 'qr': {
        const out: string[] = [];
        if (block.qrAscii) {
          const art = block.qrAscii.split('\n').filter((line) => line.length > 0);
          const artWidth = Math.max(...art.map((line) => line.length), 1);
          const indent = ' '.repeat(Math.max(0, Math.floor((inner - 2 - artWidth) / 2)));
          for (const line of art) out.push(this.panelRow(inner, `${indent}${line}`));
        } else {
          out.push(this.panelRow(inner, '  [QR CODE]'));
        }
        out.push(this.panelRow(inner, ''));
        block.instructions.forEach((step, index) => {
          out.push(this.panelRow(inner, `  ${index + 1}. ${step}`));
        });
        return out;
      }
      case 'status': {
        const sym = STATE_SYMBOL[block.state] ?? '○';
        return [this.panelRow(inner, `  ${sym} ${block.message}`)];
      }
      case 'hint': {
        return [this.panelRow(inner, `  → ${block.message}`)];
      }
      case 'action': {
        const target = block.command ?? block.url ?? '';
        return [this.panelRow(inner, `  $ ${block.label} (${target})`)];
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
