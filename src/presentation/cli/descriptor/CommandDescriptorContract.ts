import type {
  ZavorthCliFlags,
  ZavorthCliRuntime,
  CliWriter,
  CliExecutionResult,
} from '../ZavorthCliContract.js';

export type CommandFlagValueType = 'string' | 'boolean' | 'number' | 'array';

export interface CommandFlagDescriptor {
  readonly name: string;
  readonly aliases?: readonly string[];
  readonly description: string;
  readonly valueType?: CommandFlagValueType;
  readonly required?: boolean;
  readonly default?: unknown;
}

export interface CommandExecutionParams {
  readonly rawInput: string;
  readonly commandName: string;
  readonly args: string[];
  readonly flags: ZavorthCliFlags;
  readonly writer: CliWriter;
  readonly resolveRuntime: () => Promise<ZavorthCliRuntime>;
}

export type CommandHandler = (params: CommandExecutionParams) => Promise<CliExecutionResult>;

export interface CommandDescriptor {
  readonly id: string;
  readonly aliases?: readonly string[];
  readonly summary: string;
  readonly category: string;
  readonly flags?: readonly CommandFlagDescriptor[];
  readonly jsonCapable: boolean;
  readonly load: () => Promise<CommandHandler>;
}

export interface CommandSchemaExport {
  readonly id: string;
  readonly aliases: readonly string[];
  readonly summary: string;
  readonly category: string;
  readonly jsonCapable: boolean;
  readonly flags: readonly CommandFlagDescriptor[];
}
