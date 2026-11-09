import { useI18n } from '@/i18n'
import { cn } from '@/lib/utils'
import type { SessionInfo } from '@/types/zavorth'

/**
 * Pure projection of a job's run sessions into timeline rows. The unified
 * engine attaches the run's terminal status to every row; backends that
 * predate it leave those fields absent, and the row then stays verdict-free —
 * running vs finished is all that data can prove.
 */
export type CronRunState =
  | 'running'
  | 'succeeded'
  | 'failed'
  | 'timed_out'
  | 'cancelled'
  | 'finished'

export interface CronRunRow {
  id: string
  title: string
  state: CronRunState
  /** Run start in Unix seconds; null when the backend never reported one. */
  startedAtSeconds: null | number
  /** Whole elapsed seconds; null while running (a live run has no duration). */
  durationSeconds: null | number
  tokens: number
  costUsd: null | number
  /** First error line the engine recorded, for failed or timed-out runs. */
  error: null | string
}

const TERMINAL_STATE_BY_STATUS: Record<string, CronRunState> = {
  success: 'succeeded',
  failed: 'failed',
  timed_out: 'timed_out',
  cancelled: 'cancelled'
}

function runTitle(run: SessionInfo): string {
  return run.title?.trim() || run.preview?.trim() || run.id
}

/** Newest first, by start time; rows without a timestamp sink to the tail. */
export function buildCronRunRows(runs: readonly SessionInfo[]): CronRunRow[] {
  return [...runs]
    .sort((a, b) => (b.started_at || 0) - (a.started_at || 0))
    .map(run => {
      const startedAtSeconds = run.started_at > 0 ? run.started_at : null
      const endedAtSeconds = run.ended_at && run.ended_at > 0 ? run.ended_at : null
      const reportedStatus = run.run_status ? TERMINAL_STATE_BY_STATUS[run.run_status] : undefined
      const running = run.is_active || !endedAtSeconds

      // The engine's own duration beats wall-clock subtraction: it survives
      // clock skew and records the real dispatch window.
      const durationSeconds = run.duration_ms != null && run.duration_ms >= 0
        ? Math.round(run.duration_ms / 1000)
        : running || !startedAtSeconds
          ? null
          : Math.max(0, Math.round((endedAtSeconds ?? 0) - startedAtSeconds))

      const state: CronRunState = reportedStatus
        ? (reportedStatus === 'running' || run.is_active ? 'running' : reportedStatus)
        : running
          ? ('running' as const)
          : ('finished' as const)

      return {
        id: run.id,
        title: runTitle(run),
        state,
        startedAtSeconds,
        durationSeconds,
        tokens: (run.input_tokens || 0) + (run.output_tokens || 0),
        costUsd: run.actual_cost_usd ?? run.estimated_cost_usd ?? null,
        error: run.error?.trim() || null
      }
    })
}

const DOT_CLASS_BY_STATE: Record<CronRunState, string> = {
  running: 'animate-pulse bg-(--ui-blue)',
  succeeded: 'bg-(--ui-green)',
  failed: 'bg-(--ui-red)',
  timed_out: 'bg-(--ui-orange)',
  cancelled: 'bg-(--ui-text-quaternary)',
  finished: 'bg-(--ui-text-quaternary)'
}

type CronStatusLabelKey = 'runRunning' | 'runSucceeded' | 'runFailed' | 'runTimedOut' | 'runCancelled'

const VERDICT_LABEL_KEY: Partial<Record<CronRunState, CronStatusLabelKey>> = {
  running: 'runRunning',
  succeeded: 'runSucceeded',
  failed: 'runFailed',
  timed_out: 'runTimedOut',
  cancelled: 'runCancelled'
}

/**
 * Vertical run rail for one cron job: a dot per run on a connecting spine.
 * Live runs pulse blue; terminal runs carry the engine's real verdict color
 * (green success, red failure, amber timeout); verdict-free rows stay muted
 * exactly as before. The rail shows what happened without inventing outcome.
 */
export function CronRunTimeline({
  onOpenSession,
  runs
}: {
  onOpenSession?: (sessionId: string) => void
  runs: readonly SessionInfo[]
}) {
  const { t } = useI18n()
  const c = t.cron
  const rows = buildCronRunRows(runs)

  return (
    <ol className="flex flex-col">
      {rows.map((row, index) => (
        <li className="relative" key={row.id}>
          <button
            className="row-hover flex w-full items-start gap-2.5 rounded-md px-2 py-1.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
            onClick={() => onOpenSession?.(row.id)}
            type="button"
          >
            <span aria-hidden className="mt-1 flex w-2 shrink-0 flex-col items-center self-stretch">
              <span
                className={cn(
                  'size-1.5 shrink-0 rounded-full',
                  DOT_CLASS_BY_STATE[row.state]
                )}
              />
              {index < rows.length - 1 ? <span className="mt-0.5 w-px flex-1 bg-(--ui-stroke-secondary)" /> : null}
            </span>
            <span className="min-w-0 flex-1">
              <span
                className={cn(
                  'block truncate text-xs',
                  row.state === 'running' ? 'text-foreground' : 'text-foreground/85'
                )}
              >
                {row.title}
              </span>
              <span className="block truncate text-[0.62rem] text-muted-foreground/55 tabular-nums">
                {runMeta(row, c, t.agents)}
              </span>
            </span>
          </button>
        </li>
      ))}
    </ol>
  )
}

function runMeta(
  row: CronRunRow,
  c: ReturnType<typeof useI18n>['t']['cron'],
  agents: ReturnType<typeof useI18n>['t']['agents']
): string {
  const parts: string[] = []

  const verdictKey = VERDICT_LABEL_KEY[row.state]
  if (verdictKey && row.state !== 'running') {
    parts.push(c[verdictKey])
  } else if (row.state === 'running') {
    parts.push(c.runRunning)
  }

  if (row.state !== 'running' && row.durationSeconds !== null) {
    const totalSeconds = row.durationSeconds
    const minutes = Math.floor(totalSeconds / 60)
    const seconds = totalSeconds % 60

    parts.push(minutes > 0 ? agents.durationMinutes(minutes, seconds) : agents.durationSeconds(String(seconds)))
  }

  if (row.tokens > 0) {
    parts.push(agents.tokens(row.tokens))
  }

  if (row.costUsd !== null && row.costUsd >= 0.01) {
    parts.push(`$${row.costUsd.toFixed(2)}`)
  }

  if (row.startedAtSeconds !== null) {
    parts.push(new Date(row.startedAtSeconds * 1000).toLocaleString())
  }

  return parts.join(' · ')
}
