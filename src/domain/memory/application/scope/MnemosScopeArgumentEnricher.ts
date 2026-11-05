/**
 * Mnemos scope injection — the runtime decides which scopes a vault call may
 * touch, never the model and never the operator.
 *
 * Mnemos keeps one vector collection per scope. A read may touch the ladder
 * the session is allowed to see (its anchor and the personal profile of the
 * same profile); a write lands in the scope the evidence points to. The model
 * never chooses a scope and the operator is never asked: the scope is a
 * decision of the system.
 */

export const MNEMOS_MCP_SERVER_ID = 'mnemos';

/** Tools that read the vault: they receive the scopes a read may touch. */
const MNEMOS_READ_TOOLS = new Set(['search_memory', 'vault_status']);

/** Tools that write the vault: they receive the scope the write belongs to. */
const MNEMOS_WRITE_TOOLS = new Set(['index_file', 'delete_memory']);

/** The facts the injection needs from the runtime. */
export type MnemosScopePort = {
  /** The actor the call belongs to, when the runtime knows it. */
  currentActorId(): string;
  /** The scopes a read may touch, most specific first. */
  recallScopeIds(): Promise<string[]>;
  /** The scope a write belongs to, decided from the evidence of the write. */
  writeScopeIdFor(input: {
    userId: string;
    key: string;
    value?: string;
    category?: string;
  }): Promise<string>;
};

export type MnemosScopeEnrichmentInput = {
  serverId: string;
  toolName: string;
  args: Record<string, unknown>;
};

export class MnemosScopeArgumentEnricher {
  constructor(private readonly scopes: MnemosScopePort) {}

  /**
   * The arguments of the call, with the scope the runtime resolved. A tool of
   * another server, or a tool that touches no vector collection, is left
   * untouched.
   */
  public async enrich(input: MnemosScopeEnrichmentInput): Promise<Record<string, unknown>> {
    if (input.serverId !== MNEMOS_MCP_SERVER_ID) {
      return input.args;
    }

    if (MNEMOS_READ_TOOLS.has(input.toolName)) {
      const scopeIds = await this.scopes.recallScopeIds();
      return { ...input.args, scope_ids: scopeIds };
    }

    if (MNEMOS_WRITE_TOOLS.has(input.toolName)) {
      const scopeId = await this.writeScopeFor(input);
      return { ...input.args, scope_id: scopeId };
    }

    return input.args;
  }

  /**
   * The scope of a write. The file the operator is indexing is the evidence:
   * a path inside the project keeps the document with the project.
   */
  private async writeScopeFor(input: MnemosScopeEnrichmentInput): Promise<string> {
    const filePath = typeof input.args.file_path === 'string' ? input.args.file_path.trim() : '';
    const sourceFile = typeof input.args.source_file === 'string' ? input.args.source_file.trim() : '';
    const evidence = filePath || sourceFile;

    return this.scopes.writeScopeIdFor({
      userId: this.scopes.currentActorId(),
      key: evidence || input.toolName,
      value: evidence,
      category: 'mnemos_document',
    });
  }
}
