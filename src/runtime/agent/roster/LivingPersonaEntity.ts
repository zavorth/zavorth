import type {
  LivingPersonaContract,
  PersonaPosture,
  IMemoryProvider,
} from './PersonaContract.js';
import { PersonaPostureSchema } from './PersonaContract.js';
import { DynamicPersonaCompilerService } from './DynamicPersonaCompilerService.js';
import { PersonaDiskMemoryProvider } from './PersonaMemoryProvider.js';

export { type IMemoryProvider } from './PersonaContract.js';

export interface HydratedPersonaContext {
  systemPromptSupplement: string;
  memories: string[];
  posturePrompt: string;
}

export class LivingPersonaEntity {
  private readonly contract: LivingPersonaContract;
  private readonly memoryProvider: IMemoryProvider;
  private readonly compiler: DynamicPersonaCompilerService;

  constructor(
    contract: LivingPersonaContract,
    memoryProvider?: IMemoryProvider,
    compiler?: DynamicPersonaCompilerService,
  ) {
    this.contract = { ...contract, posture: { ...contract.posture } };
    this.memoryProvider = memoryProvider || new PersonaDiskMemoryProvider();
    this.compiler = compiler || new DynamicPersonaCompilerService();

    if (!this.contract.compiledPosturePrompt) {
      this.recompilePosture();
    }
  }

  public getContract(): Readonly<LivingPersonaContract> {
    return this.contract;
  }

  public getId(): string {
    return this.contract.id;
  }

  public getName(): string {
    return this.contract.name;
  }

  public getPosture(): Readonly<PersonaPosture> {
    return this.contract.posture;
  }

  public updatePosture(delta: Partial<PersonaPosture>): void {
    const merged = { ...this.contract.posture, ...delta };
    const validated = PersonaPostureSchema.parse(merged);
    this.contract.posture = validated;
    this.recompilePosture();
  }

  public async queryMemories(query: string, limit = 5): Promise<string[]> {
    return this.memoryProvider.query(this.contract.memoryNamespace, query, limit);
  }

  public async storeMemory(entry: string, metadata?: Record<string, unknown>): Promise<void> {
    return this.memoryProvider.store(this.contract.memoryNamespace, entry, metadata);
  }

  public async clearMemories(): Promise<void> {
    return this.memoryProvider.clear(this.contract.memoryNamespace);
  }

  public async hydrateContext(queryText = ''): Promise<HydratedPersonaContext> {
    const trimmedQuery = queryText.trim();
    const memories = trimmedQuery ? await this.queryMemories(trimmedQuery) : [];
    const posturePrompt = this.contract.compiledPosturePrompt || '';
    return {
      systemPromptSupplement: posturePrompt,
      memories,
      posturePrompt,
    };
  }

  public recompilePosture(): void {
    this.contract.compiledPosturePrompt = this.compiler.compilePosturePrompt(this.contract.posture);
  }
}
