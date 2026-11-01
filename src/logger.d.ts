type LogMethod = (message: string, ...metadata: unknown[]) => void;
export type ZavorthLogger = {
    debug: LogMethod;
    info: LogMethod;
    warn: LogMethod;
    error: LogMethod;
    /** Scoped child logger that prefixes messages with [scope]. */
    child: (scope: string) => ZavorthLogger;
};
/** Process-wide Zavorth logger with privacy redaction and debug gating. */
export declare const logger: ZavorthLogger;
/** Create a scoped logger, e.g. createLogger('gateway').info('started'). */
export declare function createLogger(scope: string): ZavorthLogger;
export {};
