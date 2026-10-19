import type {
  DelegationStreamEvent,
} from '../../../domain/execution/streaming/DelegationStreamEvent.js';

export interface AnsiRendererEnvironment {
  readonly term?: string | null;
  readonly isTty?: boolean;
  readonly ci?: boolean;
}

export interface AnsiInlineExecutionRendererRuntime {
  /** The output seam (default process.stdout.write; tests inject a buffer). */
  readonly write?: ((text: string) => void) | null;
  /** Injectable environment probe (default derived from process/env). */
  readonly environment?: AnsiRendererEnvironment;
}

const CLEAR_PREVIOUS_LINE = '\u001b[1A\u001b[2K'; // cursor up 1 + clear line
const ANSI_ENABLED_ENV_KEYS = ['CI', 'GITHUB_ACTIONS', 'GITLAB_CI'] as const;

/**
 * AnsiInlineExecutionRenderer (Phase P7.d) — the CLI/terminal surface.
 *
 * Interactive TTYs get a single in-place status line: every tick/heartbeat
 * clears the previous line (cursor up + clear) and rewrites status, elapsed
 * time, physical throughput and the last meaningful log line — one stable
 * row, never a log flood.
 *
 * Non-interactive environments (TERM=dumb, CI, piped output) degrade
 * gracefully: only lifecycle transitions (started/completed/failed) emit
 * clean append-only lines, with zero escape sequences — broken terminals
 * never see stray ANSI.
 */
export class AnsiInlineExecutionRenderer {
  private readonly write: (text: string) => void;
  private readonly interactive: boolean;
  private lineOpen = false;

  public constructor(runtime: AnsiInlineExecutionRendererRuntime = {}) {
    this.write = runtime.write ?? ((text: string) => process.stdout.write(text));
    const environment = runtime.environment ?? detectEnvironment();
    this.interactive = isInteractive(environment);
  }

  public consume(event: DelegationStreamEvent): void {
    if (!this.interactive) {
      this.appendLifecycleOnly(event);
      return;
    }
    switch (event.kind) {
      case 'delegation.started':
        this.lineOpen = true;
        this.write(`${this.statusLine(event)}\n`);
        return;
      case 'delegation.tick':
      case 'delegation.heartbeat':
        if (!this.lineOpen) {
          this.lineOpen = true;
        } else {
          this.write(CLEAR_PREVIOUS_LINE);
        }
        this.write(`${this.statusLine(event)}\n`);
        return;
      case 'delegation.completed':
        this.write(this.lineOpen ? `${CLEAR_PREVIOUS_LINE}${this.finalLine(event, true)}\n` : `${this.finalLine(event, true)}\n`);
        this.lineOpen = false;
        return;
      case 'delegation.failed':
        this.write(this.lineOpen ? `${CLEAR_PREVIOUS_LINE}${this.finalLine(event, false)}\n` : `${this.finalLine(event, false)}\n`);
        this.lineOpen = false;
        return;
      default:
        return;
    }
  }

  /** Degraded mode: clean append lines for lifecycle transitions only. */
  private appendLifecycleOnly(event: DelegationStreamEvent): void {
    if (event.kind === 'delegation.started') {
      this.write(`[delegation] started ${event.capabilityId} via ${event.agentId}${event.transportKind ? ` (${event.transportKind})` : ''}\n`);
      return;
    }
    if (event.kind === 'delegation.completed') {
      this.write(`[delegation] completed ${event.capabilityId} in ${Math.round(event.durationMs / 100) / 10}s (${event.outputBytes}B)\n`);
      return;
    }
    if (event.kind === 'delegation.failed') {
      this.write(`[delegation] failed ${event.capabilityId}: ${event.reason}\n`);
      return;
    }
    // ticks/heartbeats are suppressed in degraded mode — clean logs
  }

  private statusLine(event: DelegationStreamEvent): string {
    const elapsedSeconds = event.kind === 'delegation.started' ? 0 : Math.round(((event.durationMs ?? 0) / 1000) * 10) / 10;
    const rate = throughputPerSecond(event);
    const tail = event.kind === 'delegation.tick' && event.tail ? ` · ${event.tail}` : '';
    const icon = event.kind === 'delegation.heartbeat' ? '◌' : '▶';
    return `${icon} ${event.agentId} · ${event.capabilityId} · ${elapsedSeconds}s · ${rate}${tail}`;
  }

  private finalLine(event: DelegationStreamEvent, success: boolean): string {
    const elapsedSeconds = event.kind === 'delegation.completed' || event.kind === 'delegation.failed'
      ? Math.round(((event.durationMs ?? 0) / 1000) * 10) / 10
      : 0;
    if (success) {
      const outputBytes = 'outputBytes' in event && typeof event.outputBytes === 'number' ? event.outputBytes : 0;
      return `✓ ${event.agentId} · ${event.capabilityId} · done in ${elapsedSeconds}s (${outputBytes}B)`;
    }
    const reason = event.kind === 'delegation.failed' ? ` — ${event.reason}` : '';
    return `✗ ${event.agentId} · ${event.capabilityId} · failed after ${elapsedSeconds}s${reason}`;
  }
}

function throughputPerSecond(event: DelegationStreamEvent): string {
  if (event.kind !== 'delegation.tick' && event.kind !== 'delegation.heartbeat') {
    return '';
  }
  const bytesPerSecond = event.durationMs > 0
    ? Math.round((event.outputBytes / event.durationMs) * 1000)
    : event.outputBytes;
  return `${bytesPerSecond}B/s`;
}

function isInteractive(environment: AnsiRendererEnvironment): boolean {
  if (environment.ci === true) {
    return false;
  }
  if (String(environment.term ?? '').trim().toLowerCase() === 'dumb') {
    return false;
  }
  return environment.isTty === true;
}

function detectEnvironment(): AnsiRendererEnvironment {
  const env = process.env ?? {};
  const ci = ANSI_ENABLED_ENV_KEYS.some((key) => Boolean(env[key]));
  return {
    term: env.TERM ?? null,
    isTty: Boolean(process.stdout?.isTTY),
    ci,
  };
}
