import { z } from 'zod';
import {
  type WireErrorEnvelope,
} from './CanonicalWireContracts.js';
import { logger } from '../../../../logger.js';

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

export class CanonicalWireProtocol {
  private readonly registry = new Map<string, WireContractPair<unknown, unknown>>();

  public static createSuccess<T>(data: T): { ok: true; data: T } {
    return { ok: true, data };
  }

  public static createError(
    message: string,
    code = 'WIRE_VALIDATION_ERROR',
    details?: Array<{ path: Array<string | number>; message: string; code?: string }>,
  ): WireErrorEnvelope {
    return {
      ok: false,
      error: message,
      code,
      details,
    };
  }

  public register<TReq, TRes>(
    channel: string,
    requestSchema: z.ZodType<TReq>,
    responseSchema: z.ZodType<TRes>,
    handler: (request: TReq) => Promise<TRes> | TRes,
  ): this {
    if (this.registry.has(channel)) {
      throw new Error(`Wire channel "${channel}" is already registered.`);
    }

    this.registry.set(channel, {
      channel,
      requestSchema: requestSchema as z.ZodType<unknown>,
      responseSchema: responseSchema as z.ZodType<unknown>,
      handler: handler as (request: unknown) => Promise<unknown> | unknown,
    });

    return this;
  }

  public hasChannel(channel: string): boolean {
    return this.registry.has(channel);
  }

  public listChannels(): readonly string[] {
    return Array.from(this.registry.keys());
  }

  public async dispatch(
    channel: string,
    rawPayload: unknown,
  ): Promise<{ ok: boolean; data?: unknown; error?: string; code?: string; details?: unknown }> {
    const registration = this.registry.get(channel);

    if (!registration) {
      return CanonicalWireProtocol.createError(
        `Channel "${channel}" is not registered on wire protocol.`,
        'CHANNEL_NOT_FOUND',
      );
    }

    // 1. Boundary Request Validation with fail-closed schema
    const parseResult = registration.requestSchema.safeParse(rawPayload ?? {});
    if (!parseResult.success) {
      const details = parseResult.error.issues.map((issue) => ({
        path: issue.path.map((p) => (typeof p === 'symbol' ? String(p) : p)),
        message: issue.message,
        code: issue.code,
      }));

      return CanonicalWireProtocol.createError(
        `Invalid request payload on channel "${channel}": ${parseResult.error.issues[0]?.message || 'validation failed'}`,
        'WIRE_REQUEST_VALIDATION_FAILED',
        details,
      );
    }

    try {
      // 2. Safe Business Handler Invocation
      const rawResponse = await registration.handler(parseResult.data);

      // 3. Response Schema Validation
      const responseValidation = registration.responseSchema.safeParse(rawResponse);
      if (!responseValidation.success) {
        return CanonicalWireProtocol.createError(
          `Handler response violated wire contract on channel "${channel}".`,
          'WIRE_RESPONSE_CONTRACT_VIOLATION',
        );
      }

      return CanonicalWireProtocol.createSuccess(responseValidation.data);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return CanonicalWireProtocol.createError(
        `Internal wire handler exception on channel "${channel}": ${message}`,
        'INTERNAL_HANDLER_EXCEPTION',
      );
    }
  }

  public bindToIpcMain(ipcMain: ElectronIpcMainLike): void {
    for (const channel of this.registry.keys()) {
      try {
        ipcMain.removeHandler(channel);
      } catch (error) { logger.debug('Safe to ignore if handler was not registered yet', error); }

      ipcMain.handle(channel, async (_event: unknown, payload: unknown) => {
        return this.dispatch(channel, payload);
      });
    }
  }
}
