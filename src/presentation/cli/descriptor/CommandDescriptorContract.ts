import type {
  ZavorthCliFlags,
  ZavorthCliRuntime,
  CliWriter,
  CliExecutionResult,
} from '../../../../../../Projetos/Zavorth/.zavorth/worktrees/tool_wt_1792856014626/src/presentation/cli/ZavorthCliContract.ts';

export type CommandFlagValueType = 'string' | 'boolean' | 'number' | 'array';

/**
 * Risk level of a CLI command, mirrored from the universal command contract
 * so a command declares its risk once and every surface honours it.
 */
export type CommandRiskLevel = 'read_only' | 'safe_mutation' | 'sensitive_approval_required';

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
  /** Sub-commands the handler accepts, advertised in the unified help. */
  readonly subcommands?: readonly string[];
  /** Risk level carried to the universal registry (default: safe_mutation). */
  readonly riskLevel?: CommandRiskLevel;
  /** Whether the command needs an operator approval before it mutates state. */
  readonly requiresApproval?: boolean;
  readonly load: () => Promise<CommandHandler>;
}

export interface CommandSchemaExport {
  readonly id: string;
  readonly aliases: readonly string[];
  readonly summary: string;
  readonly category: string;
  readonly jsonCapable: boolean;
  readonly flags: readonly CommandFlagDescriptor[];
  readonly subcommands: readonly string[];
  readonly riskLevel: CommandRiskLevel;
  readonly requiresApproval: boolean;
}
