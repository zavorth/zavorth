/**
 * Async quit teardown coordinator.
 *
 * Quitting must run cleanup tasks (bridge disposal, overlay destruction,
 * tray removal) exactly once, bounded by a timeout so a wedged task can
 * never trap the user in the app. `begin()` is idempotent: repeated quit
 * attempts share the same run, and `onDone` fires once when it settles so
 * the shell can re-enter `app.quit()` for real.
 */

export type QuitTeardownTask = () => void | Promise<void>;

export interface QuitTeardownCoordinator {
  /** Starts (once) the teardown run; later calls return the same promise. */
  begin: () => Promise<void>;
  readonly begun: boolean;
  readonly settled: boolean;
}

export interface CreateQuitTeardownCoordinatorOptions {
  readonly timeoutMs?: number;
  readonly onDone?: () => void;
  readonly log?: (message: string) => void;
}

export const QUIT_TEARDOWN_TIMEOUT_MS = 8_000;

export function createQuitTeardownCoordinator(
  tasks: readonly QuitTeardownTask[],
  options: CreateQuitTeardownCoordinatorOptions = {},
): QuitTeardownCoordinator {
  const timeoutMs = options.timeoutMs ?? QUIT_TEARDOWN_TIMEOUT_MS;
  const log = options.log ?? (() => undefined);
  let pending: Promise<void> | null = null;
  let isSettled = false;

  const runAll = async (): Promise<void> => {
    const results = await Promise.allSettled(tasks.map(async (task) => task()));
    for (const result of results) {
      if (result.status === 'rejected') {
        const reason = result.reason;
        log(`[quit-teardown] task failed: ${reason instanceof Error ? reason.message : String(reason)}`);
      }
    }
  };

  return {
    begin(): Promise<void> {
      if (pending) {
        return pending;
      }

      pending = (async () => {
        let timer: ReturnType<typeof setTimeout> | undefined;
        try {
          await Promise.race([
            runAll(),
            new Promise<void>((resolve) => {
              timer = setTimeout(() => {
                log('[quit-teardown] timed out waiting for cleanup tasks; proceeding with quit');
                resolve();
              }, timeoutMs);
            }),
          ]);
        } finally {
          if (timer) {
            clearTimeout(timer);
          }
          isSettled = true;
          options.onDone?.();
        }
      })();

      return pending;
    },
    get begun(): boolean {
      return pending !== null;
    },
    get settled(): boolean {
      return isSettled;
    },
  };
}
