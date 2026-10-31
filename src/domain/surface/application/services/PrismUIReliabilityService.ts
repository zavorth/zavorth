import {
  GenerativeUIReliabilityService,
  type GenerativeUIErrorType,
  type GenerativeUIHealthSummary,
  type GenerativeUIRenderRecord,
  type RecordRenderInput,
} from './GenerativeUIReliabilityService.js';

export type PrismUIErrorType = GenerativeUIErrorType;
export type PrismUIHealthSummary = GenerativeUIHealthSummary;
export type PrismUIRenderRecord = GenerativeUIRenderRecord;
export type RecordPrismRenderInput = RecordRenderInput;

export interface IPrismUIReliabilityService {
  recordRender(input: RecordPrismRenderInput): void;
  recordError(
    errorType: PrismUIErrorType,
    details?: { widgetId?: string; template?: string; message?: string },
  ): void;
  recordCspViolation(details: {
    readonly widgetId: string;
    readonly directive?: string;
    readonly blockedUri?: string;
    readonly message?: string;
  }): void;
  recordTimeout(details: {
    readonly widgetId: string;
    readonly template?: string;
    readonly durationMs?: number;
    readonly message?: string;
  }): void;
  recordAstSyntaxError(details: {
    readonly widgetId: string;
    readonly template?: string;
    readonly line?: number;
    readonly cause?: string;
    readonly message?: string;
  }): void;
  getHealthSummary(windowSize?: number): PrismUIHealthSummary;
  getRecentRecords(limit?: number): readonly PrismUIRenderRecord[];
  reset(): void;
}

export class PrismUIReliabilityService extends GenerativeUIReliabilityService implements IPrismUIReliabilityService {}
