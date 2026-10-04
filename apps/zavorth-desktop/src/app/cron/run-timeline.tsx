import { useI18n } from '@/i18n'
import { cn } from '@/lib/utils'
import type { SessionInfo } from '@/types/zavorth'

/**
 * Pure projection of a job's run sessions into timeline rows. The gateway
 * reports one session per run; success/failure is NOT part of that contract,
 * so the row never claims one — running vs finished is all the data proves.
 */
export type CronRunState = 'finished' | 'running'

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
      const running = run.is_active || !endedAtSeconds

      return {
        id: run.id,
        title: runTitle(run),
        state: running ? ('running' as const) : ('finished' as const),
        startedAtSeconds,
        durationSeconds:
          running || !startedAtSeconds ? null : Math.max(0, Math.round(endedAtSeconds - startedAtSeconds)),
        tokens: (run.input_tokens || 0) + (run.output_tokens || 0),
        costUsd: run.actual_cost_usd ?? run.estimated_cost_usd ?? null
      }
    })
}

/**
 * Vertical run rail for one cron job: a dot per run on a connecting spine,
 * finished runs muted, the live one pulsing. A run session carries start/end
 * times, tokens and cost — but no pass/fail verdict, so the rail shows what
 * happened without inventing an outcome.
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
                  row.state === 'running' ? 'animate-pulse bg-(--ui-success)' : 'bg-(--ui-text-quaternary)'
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

  if (row.state === 'running') {
    parts.push(c.runRunning)
  } else if (row.durationSeconds !== null) {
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
