import type {
  CommandDescriptor,
  CommandExecutionParams,
  CommandHandler,
  CommandSchemaExport,
} from './CommandDescriptorContract.js';
import type { CliExecutionResult } from '../ZavorthCliContract.js';

export interface CommandDispatchResult extends CliExecutionResult {
  readonly matchedCommand?: string;
}

export class LazyCommandRegistry {
  private readonly descriptorsById = new Map<string, CommandDescriptor>();
  private readonly aliasMap = new Map<string, string>();
  private readonly loadedHandlers = new Map<string, CommandHandler>();

  constructor() {
    this.registerBuiltins();
  }

  public register(descriptor: CommandDescriptor): void {
    const normalizedId = this.normalizeToken(descriptor.id);
    this.descriptorsById.set(normalizedId, descriptor);
    this.aliasMap.set(normalizedId, normalizedId);

    if (descriptor.aliases) {
      for (const alias of descriptor.aliases) {
        const normalizedAlias = this.normalizeToken(alias);
        this.aliasMap.set(normalizedAlias, normalizedId);
      }
    }
  }

  public get(nameOrAlias: string): CommandDescriptor | null {
    const normalized = this.normalizeToken(nameOrAlias);
    const resolvedId = this.aliasMap.get(normalized);
    if (!resolvedId) return null;
    return this.descriptorsById.get(resolvedId) ?? null;
  }

  public has(nameOrAlias: string): boolean {
    return this.get(nameOrAlias) !== null;
  }

  public list(): readonly CommandDescriptor[] {
    return Array.from(this.descriptorsById.values());
  }

  public dumpJson(): CommandSchemaExport[] {
    return this.list().map((desc) => ({
      id: desc.id,
      aliases: desc.aliases ? [...desc.aliases] : [],
      summary: desc.summary,
      category: desc.category,
      jsonCapable: desc.jsonCapable,
      flags: desc.flags ? [...desc.flags] : [],
    }));
  }

  public generateCompletions(partial: string): string[] {
    const cleanPartial = this.normalizeToken(partial);
    const candidates = new Set<string>();

    for (const [alias, id] of this.aliasMap.entries()) {
      if (alias.startsWith(cleanPartial) || id.startsWith(cleanPartial)) {
        candidates.add(alias);
      }
    }

    return Array.from(candidates).sort();
  }

  public generateHelp(commandName?: string): string {
    if (commandName) {
      const desc = this.get(commandName);
      if (!desc) {
        return `Unknown command: "${commandName}". Run "zavorth commands" for available commands.`;
      }

      const lines: string[] = [
        `Command: ${desc.id}`,
        `Summary: ${desc.summary}`,
        `Category: ${desc.category}`,
        `JSON Support: ${desc.jsonCapable ? 'Yes (--json)' : 'No'}`,
      ];

      if (desc.aliases && desc.aliases.length > 0) {
        lines.push(`Aliases: ${desc.aliases.join(', ')}`);
      }

      if (desc.flags && desc.flags.length > 0) {
        lines.push('Flags:');
        for (const flag of desc.flags) {
          const aliasStr = flag.aliases && flag.aliases.length > 0 ? ` (${flag.aliases.map((a) => `--${a}`).join(', ')})` : '';
          const reqStr = flag.required ? ' [required]' : '';
          const typeStr = flag.valueType ? ` <${flag.valueType}>` : '';
          lines.push(`  --${flag.name}${aliasStr}${typeStr}${reqStr}`);
          lines.push(`      ${flag.description}`);
        }
      }

      return lines.join('\n');
    }

    const schemas = this.dumpJson();
    const byCategory = new Map<string, CommandSchemaExport[]>();
    for (const schema of schemas) {
      const list = byCategory.get(schema.category) || [];
      list.push(schema);
      byCategory.set(schema.category, list);
    }

    const lines: string[] = ['Zavorth CLI Command Catalog', ''];
    for (const [category, items] of byCategory.entries()) {
      lines.push(`[${category.toUpperCase()}]`);
      for (const item of items) {
        const aliasStr = item.aliases.length > 0 ? ` (aliases: ${item.aliases.join(', ')})` : '';
        lines.push(`  ${item.id.padEnd(20)} ${item.summary}${aliasStr}`);
      }
      lines.push('');
    }

    lines.push('Run "zavorth commands --json" for machine-readable schema inspection.');
    return lines.join('\n');
  }

  public async dispatch(
    commandName: string,
    params: CommandExecutionParams,
  ): Promise<CommandDispatchResult | null> {
    const desc = this.get(commandName);
    if (!desc) return null;

    let handler = this.loadedHandlers.get(desc.id);
    if (!handler) {
      handler = await desc.load();
      this.loadedHandlers.set(desc.id, handler);
    }

    const result = await handler(params);
    return {
      ...result,
      matchedCommand: desc.id,
    };
  }

  private registerBuiltins(): void {
    // 1. commands catalog
    this.register({
      id: 'commands',
      aliases: ['help-catalog', 'command-list'],
      summary: 'List all available Zavorth commands and parameter schemas',
      category: 'system',
      jsonCapable: true,
      flags: [
        {
          name: 'json',
          description: 'Output command catalog in structured JSON schema format',
          valueType: 'boolean',
        },
      ],
      load: async () => {
        return async (params: CommandExecutionParams): Promise<CliExecutionResult> => {
          if (params.flags.json) {
            const schemaJson = JSON.stringify(this.dumpJson(), null, 2);
            params.writer.line(schemaJson);
            return {
              ok: true,
              handled: true,
              output: [schemaJson],
              error: null,
            };
          }

          const helpText = this.generateHelp();
          params.writer.line(helpText);
          return {
            ok: true,
            handled: true,
            output: helpText.split('\n'),
            error: null,
          };
        };
      },
    });

    // 2. help for specific command
    this.register({
      id: 'help',
      aliases: ['h', '--help', '-h'],
      summary: 'Show help and usage documentation for a command',
      category: 'system',
      jsonCapable: false,
      load: async () => {
        return async (params: CommandExecutionParams): Promise<CliExecutionResult> => {
          const targetCommand = params.args[0];
          const helpText = this.generateHelp(targetCommand);
          params.writer.line(helpText);
          return {
            ok: true,
            handled: true,
            output: helpText.split('\n'),
            error: null,
          };
        };
      },
    });

    // 3. version
    this.register({
      id: 'version',
      aliases: ['-v', '--version'],
      summary: 'Show Zavorth CLI version and runtime build metadata',
      category: 'system',
      jsonCapable: true,
      load: async () => {
        return async (params: CommandExecutionParams): Promise<CliExecutionResult> => {
          const versionPayload = {
            version: '2.0.0',
            runtime: 'node-lts',
            build: 'sovereign-production',
          };

          if (params.flags.json) {
            const jsonText = JSON.stringify(versionPayload, null, 2);
            params.writer.line(jsonText);
            return {
              ok: true,
              handled: true,
              output: [jsonText],
              error: null,
            };
          }

          const line = `Zavorth v${versionPayload.version} (${versionPayload.build})`;
          params.writer.line(line);
          return {
            ok: true,
            handled: true,
            output: [line],
            error: null,
          };
        };
      },
    });

    // 4. cards & asset settlement (F18.2)
    this.register({
      id: 'cards',
      aliases: ['card-list', 'virtual-cards'],
      summary: 'Manage N-cards and declarative spending policies (F18.2)',
      category: 'finance',
      jsonCapable: true,
      flags: [
        { name: 'json', description: 'Output cards in JSON format', valueType: 'boolean' },
      ],
      load: async () => {
        const { UniversalAssetSettlementEngine } = await import('../../../services/transaction/UniversalAssetSettlementEngine.js');
        const engine = new UniversalAssetSettlementEngine();
        return async (params: CommandExecutionParams): Promise<CliExecutionResult> => {
          const cards = engine.getCardService().listCards();
          const summary = engine.getBalanceSummary();
          const payload = { cards, summary };

          if (params.flags.json) {
            const out = JSON.stringify(payload, null, 2);
            params.writer.line(out);
            return { ok: true, handled: true, output: [out], error: null };
          }

          const lines = [
            '=== Zavorth Universal Card & Asset Settlement Plane ===',
            `Active Cards: ${summary.activeCardsCount} | Total Transactions: ${summary.totalTransactionsCount}`,
          ];
          for (const card of cards) {
            lines.push(`- Card ${card.cardId} (${card.mode}): Limit ${card.spendLimit} ${card.currency} [Status: ${card.status}]`);
          }
          const text = lines.join('\n');
          params.writer.line(text);
          return { ok: true, handled: true, output: lines, error: null };
        };
      },
    });

    // 5. memory-graph (F18.3)
    this.register({
      id: 'memory-graph',
      aliases: ['graph-memory', 'mnemos-graph'],
      summary: 'Inspect and traverse Mnemos 4.0 hierarchical knowledge graph (F18.3)',
      category: 'memory',
      jsonCapable: true,
      flags: [
        { name: 'query', description: 'Search query for hybrid graph retrieval', valueType: 'string' },
        { name: 'json', description: 'Output graph in JSON format', valueType: 'boolean' },
      ],
      load: async () => {
        const { KnowledgeGraphMemoryService } = await import('../../../services/memory/KnowledgeGraphMemoryService.js');
        const memory = new KnowledgeGraphMemoryService();
        return async (params: CommandExecutionParams): Promise<CliExecutionResult> => {
          const query = params.args[0] || 'project';
          const searchResult = memory.hybridSearch(query);

          if (params.flags.json) {
            const out = JSON.stringify(searchResult, null, 2);
            params.writer.line(out);
            return { ok: true, handled: true, output: [out], error: null };
          }

          const lines = [
            `=== Mnemos 4.0 Knowledge Graph (Query: "${query}") ===`,
            `Matched Entities: ${searchResult.matchedEntities.length} | Latency: ${searchResult.latencyMs}ms`,
          ];
          for (const entity of searchResult.matchedEntities) {
            lines.push(`- [${entity.type}] ${entity.label} (${entity.tier})`);
          }
          const text = lines.join('\n');
          params.writer.line(text);
          return { ok: true, handled: true, output: lines, error: null };
        };
      },
    });

    // 6. swarm (F18.4)
    this.register({
      id: 'swarm',
      aliases: ['agents-swarm', 'a2a-mesh'],
      summary: 'Inspect A2A agent swarm peers and marketplace tasks (F18.4)',
      category: 'swarm',
      jsonCapable: true,
      flags: [
        { name: 'json', description: 'Output swarm fleet in JSON format', valueType: 'boolean' },
      ],
      load: async () => {
        const { AgentSwarmMeshService } = await import('../../../runtime/external-agents/AgentSwarmMeshService.js');
        const swarm = new AgentSwarmMeshService();
        return async (params: CommandExecutionParams): Promise<CliExecutionResult> => {
          const peers = swarm.listPeers();
          if (params.flags.json) {
            const out = JSON.stringify({ peers }, null, 2);
            params.writer.line(out);
            return { ok: true, handled: true, output: [out], error: null };
          }

          const lines = [
            '=== Autonomous Agent Swarm & A2A Task Marketplace ===',
            `Registered Peers: ${peers.length}`,
          ];
          for (const peer of peers) {
            lines.push(`- ${peer.name} (${peer.agentId}): Rep: ${peer.reputationScore} | Price: ${peer.pricePerTaskSatoshis} sats | Status: ${peer.status}`);
          }
          const text = lines.join('\n');
          params.writer.line(text);
          return { ok: true, handled: true, output: lines, error: null };
        };
      },
    });

    // 7. mcts-plan (F18.5)
    this.register({
      id: 'mcts-plan',
      aliases: ['plan-mcts', 'mcts'],
      summary: 'Run Monte Carlo Tree Search trajectory simulations for mission planning (F18.5)',
      category: 'planning',
      jsonCapable: true,
      flags: [
        { name: 'objective', description: 'Mission objective for trajectory simulation', valueType: 'string' },
        { name: 'json', description: 'Output simulation in JSON format', valueType: 'boolean' },
      ],
      load: async () => {
        const { AdaptiveMctsMissionHarness } = await import('../../../services/mission/AdaptiveMctsMissionHarness.js');
        const harness = new AdaptiveMctsMissionHarness();
        return async (params: CommandExecutionParams): Promise<CliExecutionResult> => {
          const objective = params.args[0] || 'Execute safe operational task';
          const simulation = await harness.planMission(`mission_${Date.now()}`, objective, [
            { actionName: 'safe_path', actionParams: {}, baseSuccessProbability: 0.85, riskScore: 0.1, estimatedTokens: 300 },
            { actionName: 'fast_path', actionParams: {}, baseSuccessProbability: 0.70, riskScore: 0.4, estimatedTokens: 150 },
          ]);

          if (params.flags.json) {
            const out = JSON.stringify(simulation, null, 2);
            params.writer.line(out);
            return { ok: true, handled: true, output: [out], error: null };
          }

          const lines = [
            `=== MCTS Trajectory Simulation: "${objective}" ===`,
            `Recommended Topology: ${simulation.recommendedTopology} | Selected Action: ${simulation.selectedNode.actionName}`,
            `Projected Success Probability: ${Math.round(simulation.projectedSuccessProbability * 100)}%`,
          ];
          const text = lines.join('\n');
          params.writer.line(text);
          return { ok: true, handled: true, output: lines, error: null };
        };
      },
    });

    // 8. evolve (F18.6)
    this.register({
      id: 'evolve',
      aliases: ['self-refine', 'auto-evolve'],
      summary: 'Inspect self-refining evolution proposals and tool repair receipts (F18.6)',
      category: 'evolution',
      jsonCapable: true,
      flags: [
        { name: 'json', description: 'Output proposals in JSON format', valueType: 'boolean' },
      ],
      load: async () => {
        const { SelfRefiningExecutionLoopService } = await import('../../../services/evolution/SelfRefiningExecutionLoopService.js');
        const evolutionService = new SelfRefiningExecutionLoopService();
        return async (params: CommandExecutionParams): Promise<CliExecutionResult> => {
          const proposals = evolutionService.listProposals();
          if (params.flags.json) {
            const out = JSON.stringify({ proposals }, null, 2);
            params.writer.line(out);
            return { ok: true, handled: true, output: [out], error: null };
          }

          const lines = [
            '=== Self-Refining Execution Loop & Continuous Evolution ===',
            `Pending Evolution Proposals: ${proposals.length}`,
          ];
          for (const prop of proposals) {
            lines.push(`- [${prop.status}] ${prop.toolId}: ${prop.rationale} (Rollback: ${prop.rollbackKey})`);
          }
          const text = lines.join('\n');
          params.writer.line(text);
          return { ok: true, handled: true, output: lines, error: null };
        };
      },
    });
  }

  private normalizeToken(token: string): string {
    return token.trim().toLowerCase();
  }
}

export const globalLazyCommandRegistry = new LazyCommandRegistry();
