/**
 * Normalize unknown thrown values for catch blocks across the runtime.
 */
export type ErrorLike = {
    message: string;
    stack?: string;
    name?: string;
    code?: string | number;
    [key: string]: unknown;
};
export declare function asErrorLike(error: unknown): ErrorLike;
export declare function errorMessage(error: unknown, fallback?: string): string;
