import * as path from "node:path";
import { loadObservabilityYaml, selectRawNumber, selectRawString } from "../../shared/config/observabilityGate.js";

const DEFAULT_APP_LOG_RETENTION_DAYS = 7;
const DEFAULT_CALL_LOG_RETENTION_DAYS = 7;
const DEFAULT_APP_LOG_MAX_SIZE = 50 * 1024 * 1024;
const DEFAULT_APP_LOG_MAX_FILES = 20;
const DEFAULT_CALL_LOG_MAX_ENTRIES = 10000;
const DEFAULT_CALL_LOGS_TABLE_MAX_ROWS = 100000;
const DEFAULT_PROXY_LOGS_TABLE_MAX_ROWS = 100000;
const DEFAULT_APP_LOG_PATH = path.join(process.cwd(), "logs", "application", "app.log");

function parsePositiveInt(value: string | undefined, fallback: number): number {
  if (!value) return fallback;
  const parsed = Number.parseInt(value, 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

export function parseFileSize(raw: string | undefined): number {
  if (!raw) return DEFAULT_APP_LOG_MAX_SIZE;
  const match = raw.match(/^(\d+)\s*(k|m|g|kb|mb|gb)?$/i);
  if (!match) return DEFAULT_APP_LOG_MAX_SIZE;
  const num = parseInt(match[1], 10);
  const unit = (match[2] || "").toLowerCase();
  switch (unit) {
    case "k":
    case "kb":
      return num * 1024;
    case "m":
    case "mb":
      return num * 1024 * 1024;
    case "g":
    case "gb":
      return num * 1024 * 1024 * 1024;
    default:
      return num;
  }
}

export function getAppLogToFile(): boolean {
  return process.env.APP_LOG_TO_FILE !== "false";
}

export function getAppLogFilePath(): string {
  return process.env.APP_LOG_FILE_PATH || DEFAULT_APP_LOG_PATH;
}

export function getAppLogMaxFileSize(): number {
  const selected = selectRawString({
    yamlValue: loadObservabilityYaml().logMaxFileSize ?? null,
    envValue: process.env.APP_LOG_MAX_FILE_SIZE ?? null,
    envVar: 'APP_LOG_MAX_FILE_SIZE',
    yamlKey: 'logMaxFileSize',
  });
  return parseFileSize(selected.value ?? undefined);
}

export function getAppLogRetentionDays(): number {
  const selected = selectRawNumber({
    yamlValue: loadObservabilityYaml().logRetentionDays ?? null,
    envValue: process.env.APP_LOG_RETENTION_DAYS ?? null,
    envVar: 'APP_LOG_RETENTION_DAYS',
    yamlKey: 'logRetentionDays',
  });
  return selected.value ?? parsePositiveInt(process.env.APP_LOG_RETENTION_DAYS, DEFAULT_APP_LOG_RETENTION_DAYS);
}

export function getCallLogRetentionDays(): number {
  const selected = selectRawNumber({
    yamlValue: loadObservabilityYaml().callLogRetentionDays ?? null,
    envValue: process.env.CALL_LOG_RETENTION_DAYS ?? null,
    envVar: 'CALL_LOG_RETENTION_DAYS',
    yamlKey: 'callLogRetentionDays',
  });
  return selected.value ?? parsePositiveInt(process.env.CALL_LOG_RETENTION_DAYS, DEFAULT_CALL_LOG_RETENTION_DAYS);
}

export function getAppLogMaxFiles(): number {
  const selected = selectRawNumber({
    yamlValue: loadObservabilityYaml().logMaxFiles ?? null,
    envValue: process.env.APP_LOG_MAX_FILES ?? null,
    envVar: 'APP_LOG_MAX_FILES',
    yamlKey: 'logMaxFiles',
  });
  return selected.value ?? parsePositiveInt(process.env.APP_LOG_MAX_FILES, DEFAULT_APP_LOG_MAX_FILES);
}

export function getCallLogMaxEntries(): number {
  const selected = selectRawNumber({
    yamlValue: loadObservabilityYaml().callLogMaxEntries ?? null,
    envValue: process.env.CALL_LOG_MAX_ENTRIES ?? null,
    envVar: 'CALL_LOG_MAX_ENTRIES',
    yamlKey: 'callLogMaxEntries',
  });
  return selected.value ?? parsePositiveInt(process.env.CALL_LOG_MAX_ENTRIES, DEFAULT_CALL_LOG_MAX_ENTRIES);
}

export function getCallLogsTableMaxRows(): number {
  return parsePositiveInt(process.env.CALL_LOGS_TABLE_MAX_ROWS, DEFAULT_CALL_LOGS_TABLE_MAX_ROWS);
}

export function getProxyLogsTableMaxRows(): number {
  return parsePositiveInt(process.env.PROXY_LOGS_TABLE_MAX_ROWS, DEFAULT_PROXY_LOGS_TABLE_MAX_ROWS);
}

export function getAppLogLevel(defaultLevel: string): string {
  const selected = selectRawString({
    yamlValue: loadObservabilityYaml().logLevel ?? null,
    envValue: process.env.APP_LOG_LEVEL ?? null,
    envVar: 'APP_LOG_LEVEL',
    yamlKey: 'logLevel',
  });
  return selected.value ?? defaultLevel;
}

export function getAppLogFormat(defaultFormat: string): string {
  const selected = selectRawString({
    yamlValue: loadObservabilityYaml().logFormat ?? null,
    envValue: process.env.APP_LOG_FORMAT ?? null,
    envVar: 'APP_LOG_FORMAT',
    yamlKey: 'logFormat',
  });
  return selected.value ?? defaultFormat;
}
