import { z } from 'zod';
import { type WireErrorEnvelope } from './CanonicalWireContracts.js';
export interface WireContractPair<TReq, TRes> {
    readonly channel: string;
    readonly requestSchema: z.ZodType<TReq>;
    readonly responseSchema: z.ZodType<TRes>;
    readonly handler: (request: TReq) => Promise<TRes> | TRes;
}
export interface ElectronIpcMainLike {
    handle(channel: string, listener: (event: unknown, ...args: unknown[]) => Promise<unknown> | unknown): void;
    removeHandler(channel: string): void;
}
export declare class CanonicalWireProtocol {
    private readonly registry;
    static createSuccess<T>(data: T): {
        ok: true;
        data: T;
    };
    static createError(message: string, code?: string, details?: Array<{
        path: Array<string | number>;
        message: string;
        code?: string;
    }>): WireErrorEnvelope;
    register<TReq, TRes>(channel: string, requestSchema: z.ZodType<TReq>, responseSchema: z.ZodType<TRes>, handler: (request: TReq) => Promise<TRes> | TRes): this;
    hasChannel(channel: string): boolean;
    listChannels(): readonly string[];
    dispatch(channel: string, rawPayload: unknown): Promise<{
        ok: boolean;
        data?: unknown;
        error?: string;
        code?: string;
        details?: unknown;
    }>;
    bindToIpcMain(ipcMain: ElectronIpcMainLike): void;
}
