import { ZavorthLlmRuntimeService } from '../../domain/providers/application/services/ZavorthLlmRuntimeService.js';
import type { PersonaSynthesisLlmClient } from '../../domain/execution/infrastructure/agent/roster/DynamicPersonaCompilerService.js';

export interface PersonaSynthesisLlmClientOptions {
  readonly runtime?: Pick<ZavorthLlmRuntimeService, 'synthesize'>;
}

export class RealPersonaSynthesisLlmClient implements PersonaSynthesisLlmClient {
  private readonly runtime: Pick<ZavorthLlmRuntimeService, 'synthesize'>;

  public constructor(options: PersonaSynthesisLlmClientOptions = {}) {
    this.runtime = options.runtime ?? new ZavorthLlmRuntimeService();
  }

  public async completePrompt(prompt: string): Promise<string> {
    const result = await this.runtime.synthesize(
      'You are the Zavorth Persona Synthesis Engine. Follow the user instruction exactly and output only the requested payload.',
      prompt,
      { temperature: 0.2 },
    );
    return result.content;
  }
}
