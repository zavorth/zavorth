import { logger } from '../../../logger.js';
import { Plan } from '../../../contracts/core/PlanContract.js';
import { Task } from '../../../contracts/core/TaskContract.js';
import { config, findModelForProvider } from '../../../shared/config/index.js';
import { StructuredPlanner } from './StructuredPlanner.js';
import { ProviderResolutionLadderService } from '../../providers/application/services/ProviderResolutionLadderService.js';
import { asErrorLike } from '../../../utils/errorLike.js';

export class UniversalPlanner {
  private planner: StructuredPlanner;

  constructor() {
    this.planner = new StructuredPlanner();
  }

  public async generatePlan(task: Task): Promise<Plan> {
    let resolvedTarget: { providerId: string; modelId?: string } | null = null;
    try {
      resolvedTarget = new ProviderResolutionLadderService().resolveProvider({
        agentProfileProvider: String(config.llmProvider || '').trim() || null,
        skipCredentialCheck: true,
      });
    } catch (error) { logger.debug('Retain fallback to configured provider if ladder resolution failed', error); }

    const providerName = resolvedTarget?.providerId || String(config.llmProvider || '').trim() || 'not-configured';
    const modelName = providerName === 'not-configured'
      ? 'none'
      : (resolvedTarget?.modelId || findModelForProvider(providerName) || 'provider-default');
    const prompt = this.buildPrompt(task);

    try {
      if (providerName === 'not-configured') {
        throw new Error('No provider selected. Choose a provider before planning.');
      }
      const result = await this.planner.generatePlan(task, prompt);
      return result.plan;
    } catch (error: unknown) {
      const err = asErrorLike(error);
      logger.error('[UniversalPlanner] Planning error:', err.message);
      throw new Error(`Planner error (${providerName}/${modelName}): ${err.message}`);
    }
  }

  private buildPrompt(task: Task): string {
    return `
You are operating in ZAVORTH PLANNER mode. Your job is to generate a valid technical plan in JSON.
Respond only with JSON, without Markdown.

Available tools:
1. web_search
   ? args: { "query": "string" }

Expected contract:
{
  "objective": "string",
  "context": "string",
  "assumptions": ["string"],
  "executor_recommendation": "local_executor | codex | external_executor | zavorthBridge | gemini_cli | jules",
  "workspace_recommendation": "alias or path",
  "risk_level": 0 | 1 | 2 | 3,
  "requires_approval": true,
  "steps": [
    {
      "step_id": "string",
      "type": "shell" | "tool",
      "description": "string",
      "tool": "web_search",
      "command": "string",
      "args": {},
      "file_targets": ["string"],
      "expected_output": "string",
      "sensitive": false
    }
  ],
  "validation_steps": ["string"],
  "success_condition": "string",
  "rollback_condition": "string",
  "notes": ["string"]
}

User task: "${task.raw_message}"
Normalized message: "${task.normalized_message}"
Previous context: "${task.parent_task_id || 'None'}"

Executor selection:
? "local_executor" for simple shell work on the local host ? "codex" for code work in the Windows workspace ? "external_executor" for delegation to ExternalExecutor/WSL ? "zavorthBridge" for flows that need the real ZavorthBridge interface ? "gemini_cli" for codebase analysis/refactoring with Gemini AI in the terminal ? "jules" for asynchronous GitHub repository tasks (bug fixes, PRs, tests)
    `.trim();
  }
}
