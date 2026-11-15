declare module 'sql.js' {
  interface SqlJsStatic {
    Database: new (data?: ArrayLike<number> | Buffer | null) => SqlJsDatabase;
  }

  interface SqlJsDatabase {
    run(sql: string, params?: unknown[]): void;
    exec(sql: string): QueryExecResult[];
    prepare(sql: string): Statement;
    export(): Uint8Array;
    close(): void;
  }

  interface Statement {
    bind(params?: unknown[]): boolean;
    step(): boolean;
    get(params?: unknown[]): unknown[];
    getColumnNames(): string[];
    free(): boolean;
  }

  interface QueryExecResult {
    columns: string[];
    values: unknown[][];
  }

  export type Database = SqlJsDatabase;

  export default function initSqlJs(config?: Record<string, unknown>): Promise<SqlJsStatic>;
}

declare module 'msedge-tts' {
  export class MsEdgeTTS {
    setMetadata(voice: string, outputFormat: string): Promise<void>;
    toStream(text: string): ReadableStream<Uint8Array> | AsyncIterable<Uint8Array>;
  }
}

declare module 'onnxruntime-node' {
  export interface InferenceSession {
    run(feeds: Record<string, unknown>): Promise<Record<string, { data: Float32Array | number[] }>>;
  }
  export const InferenceSession: new (modelPath: string, options?: Record<string, unknown>) => InferenceSession;
}

declare module 'pdf-parse' {
  interface PdfData {
    numpages: number;
    numrender: number;
    info: Record<string, unknown>;
    metadata: Record<string, unknown>;
    text: string;
    version: string;
  }
  function pdfParse(dataBuffer: Buffer): Promise<PdfData>;
  export default pdfParse;
}

declare module 'qrcode' {
  export function toDataURL(text: string, options?: Record<string, unknown>): Promise<string>;
  export function toString(text: string, options?: Record<string, unknown>): Promise<string>;
}

declare module '@zavorth/plugin-sdk' {
  export type DefinePluginInput = {
    id: string;
    label?: string;
    version?: string;
    kind?: string;
    summary?: string;
    description?: string;
    tags?: string[];
    capabilities?: Array<string | ({ id: string } & Record<string, unknown>)>;
    tools?: Record<string, unknown>;
    hooks?: Record<string, (...args: unknown[]) => unknown> | Array<{ event: string; handler: (...args: unknown[]) => unknown }>;
    permissions?: Array<Record<string, unknown>> | 'auto';
    policy?: Record<string, unknown>;
    entrypoint?: { module?: string; exportName?: string; runtime?: string };
    setup?: (ctx: unknown) => void | Promise<void>;
    zavorthVersion?: string;
  };

  export type DefinedPlugin = {
    kind: 'zavorth.defined-plugin';
    manifest: unknown;
  };

  export function definePlugin(input: DefinePluginInput): DefinedPlugin;
  export function isDefinedPlugin(value: unknown): value is DefinedPlugin;
}

