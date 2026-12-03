import { asErrorLike } from '../../../utils/errorLike';

/**
 * Structured Logger — Pino-based logger for ZavorthGateway
 *
 * Usage:
 *   import { logger } from "@/shared/utils/logger";
 *   const log = logger.child({ module: "proxy" });
 *   log.info({ model: "gpt-4o" }, "Request received");
 *   log.error({ err }, "Connection failed");
 *
 * In development, output is pretty-printed via pino-pretty.
 * In production, output is structured JSON for log aggregation.
 *
 * When APP_LOG_TO_FILE is enabled (default: true), logs are also written
 * as JSON lines to the file specified by APP_LOG_FILE_PATH.
 */
import pino from "pino";
import { resolve } from "path";
import { getLogConfig, initLogRotation } from "../../lib/logRotation";
import { getAppLogLevel } from "../../lib/logEnv";

const isDev = process.env.NODE_ENV !== "production";
const isTest = process.env.NODE_ENV === "test" || !!process.env.JEST_WORKER_ID;
// A bundled CLI has no node_modules tree for pino's worker-thread transport
// targets, so file logging must use the synchronous stream destination.
const isStandaloneBundle =
  process.env.ZAVORTH_STANDALONE === "1" ||
  /(?:^|[\\/])zavorth-bundle\.cjs$/i.test(process.argv[1] || "");

const baseConfig: pino.LoggerOptions = {
  level: getAppLogLevel(isDev ? "debug" : "info"),
  base: { service: "ZavorthGateway" },
  timestamp: pino.stdTimeFunctions.isoTime,
  formatters: {
    level(label: string) {
      return { level: label };
    },
  },
};

function getTransportCompatibleConfig(): pino.LoggerOptions {
  const { formatters, ...rest } = baseConfig;
  if (!formatters) return rest;

  const { level: _levelFormatter, ...safeFormatters } = formatters;
  return Object.keys(safeFormatters).length > 0 ? { ...rest, formatters: safeFormatters } : rest;
}

let loggerInstance: pino.Logger | null = null;
let shutdownFn: (() => Promise<void>) | null = null;

/**
 * Build the logger with optional file transport.
 * Uses pino transport targets for all destinations.
 */
function buildLogger(): { logger: pino.Logger; shutdown: () => Promise<void> } {
  const logConfig = getLogConfig();
  const logLevel = (baseConfig.level as string) || "info";
  const transportConfig = getTransportCompatibleConfig();

  // In test environment, use console-only logging to avoid worker thread leaks
  const useFileLogging = logConfig.logToFile && !isTest;

  // If file logging is enabled, set up dual transport (stdout + file)
  if (useFileLogging) {
    try {
      // Initialize log directory and rotation
      initLogRotation();

      // Resolve to absolute path for pino worker threads
      const absLogPath = resolve(logConfig.logFilePath);

      if (isStandaloneBundle) {
        // Standalone bundles cannot resolve pino/file or pino-pretty in a
        // worker thread. Write JSON to stdout and the file synchronously.
        const fileDestination = pino.destination({ dest: absLogPath, mkdir: true, sync: true });
        const logger = pino(
          baseConfig,
          pino.multistream([
            { stream: process.stdout, level: logLevel as pino.Level },
            { stream: fileDestination, level: logLevel as pino.Level },
          ]),
        );
        return {
          logger,
          shutdown: () => new Promise<void>((resolveShutdown) => {
            fileDestination.flush?.();
            setImmediate(resolveShutdown);
          }),
        };
      }

      if (isDev) {
        // Dev: pino-pretty → stderr (stdout is reserved for command payloads), JSON → file
        const logger = pino({
          ...transportConfig,
          transport: {
            targets: [
              {
                target: "pino-pretty",
                options: {
                  colorize: true,
                  translateTime: "HH:MM:ss.l",
                  ignore: "pid,hostname,service",
                  messageFormat: "[{module}] {msg}",
                  destination: 2,
                },
                level: logLevel,
              },
              {
                target: "pino/file",
                options: { destination: absLogPath, mkdir: true },
                level: logLevel,
              },
            ],
          },
        });

        return {
          logger,
          shutdown: () => new Promise<void>((resolve) => {
            logger.flush?.();
            setImmediate(resolve);
          }),
        };
      }

      // Production: JSON → stdout + JSON → file
      const logger = pino({
        ...transportConfig,
        transport: {
          targets: [
            {
              target: "pino/file",
              options: { destination: 1 }, // stdout
              level: logLevel,
            },
            {
              target: "pino/file",
              options: { destination: absLogPath, mkdir: true },
              level: logLevel,
            },
          ],
        },
      });

      return {
        logger,
        shutdown: () => new Promise<void>((resolve) => {
          logger.flush?.();
          setImmediate(resolve);
        }),
      };
    } catch (error: unknown) { const err = asErrorLike(error);
      // Log the actual error for diagnostics (issue #165)
      try {
        process.stderr.write(
          `[logger] Failed to set up file transport, attempting sync fallback: ${(err as Error)?.message || err}\n`
        );
      } catch (error: unknown) { const err = asErrorLike(error); }

      // Fallback: use sync pino.destination() instead of worker-thread transport
      // pino.transport() uses worker threads which can fail in Next.js production bundles
      try {
        const absLogPath = resolve(logConfig.logFilePath);
        const fileDestination = pino.destination({ dest: absLogPath, mkdir: true, sync: true });

        // Production fallback: JSON to both stdout and file via multistream
        const logger = pino(
          baseConfig,
          pino.multistream([
            { stream: process.stdout, level: logLevel as pino.Level },
            { stream: fileDestination, level: logLevel as pino.Level },
          ])
        );

        return {
          logger,
          shutdown: () => new Promise<void>((resolve) => {
            fileDestination.flush?.();
            setImmediate(resolve);
          }),
        };
      } catch (fallbackErr: unknown) {
        try {
          process.stderr.write(
            `[logger] Sync fallback also failed, falling back to console only: ${(fallbackErr as Error)?.message || fallbackErr}\n`
          );
        } catch (error: unknown) { const err = asErrorLike(error); }
      }
    }
  }

  // Console-only (no file logging)
  if (isDev && !isTest) {
    const logger = pino({
      ...baseConfig,
      transport: {
        target: "pino-pretty",
        options: {
          colorize: true,
          translateTime: "HH:MM:ss.l",
          ignore: "pid,hostname,service",
          messageFormat: "[{module}] {msg}",
          destination: 2,
        },
      },
    });

    return {
      logger,
      shutdown: () => new Promise<void>((resolve) => {
        logger.flush?.();
        setImmediate(resolve);
      }),
    };
  }

  // Test mode or production without file logging: plain pino, no worker threads
  const logger = pino(baseConfig);
  return {
    logger,
    shutdown: () => Promise.resolve(),
  };
}

function getLogger(): pino.Logger {
  if (!loggerInstance) {
    const { logger, shutdown } = buildLogger();
    loggerInstance = logger;
    shutdownFn = shutdown;
  }
  return loggerInstance;
}

export const logger = new Proxy({} as pino.Logger, {
  get(_target, prop, receiver) {
    const l = getLogger();
    const value = Reflect.get(l, prop, receiver);
    if (typeof value === "function") {
      return value.bind(l);
    }
    return value;
  },
});

/**
 * Shutdown the logger and flush any pending writes.
 * Call this in test teardown or process exit handlers.
 */
export async function shutdownLogger(): Promise<void> {
  if (shutdownFn) {
    await shutdownFn();
    shutdownFn = null;
  }
  loggerInstance = null;
}

/**
 * Create a child logger with a module tag.
 * @param {string} module - Module name for log context (e.g., "proxy", "db", "sse")
 * @returns {pino.Logger}
 */
export function createLogger(module: string) {
  return getLogger().child({ module });
}

export default logger;