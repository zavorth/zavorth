import { logger } from '../../ai-gateway/shared/utils/logger.js';
import { ExecutionRequest, ExecutionResult } from '../../contracts/runtime/ExecutionContract.js';
import type { ILlmProvider } from '../../domain/providers/domain/ports/ILanguageModelProvider.js';
import { GeminiProvider } from '../../domain/providers/infrastructure/adapters/GeminiProvider.js';
import { DangerousCommandBlocker } from '../../domain/security/DangerousCommandBlocker.js';

export class SelfHealingService {
  private llm: ILlmProvider;

  constructor(llm?: ILlmProvider) {
    this.llm = llm ?? new GeminiProvider();
  }

  public async analyzeAndProposeFix(
    request: ExecutionRequest,
    failedResult: ExecutionResult,
    osPlatform: NodeJS.Platform = process.platform,
  ): Promise<string | null> {
    try {
      const errorLog =
        failedResult.stderr ||
        failedResult.error_message ||
        failedResult.stdout ||
        'unknown error.';

      const prompt = [
        `Zavorth attempted to execute a command in environment (${request.executor}) but failed.`,
        `Operating System: ${osPlatform}`,
        `Workspace: ${request.workspace}`,
        '',
        '=== ORIGINAL OBJECTIVE ===',
        request.objective,
        '',
        '=== ATTEMPTED INSTRUCTIONS ===',
        request.instructions.join('\n'),
        '',
        '=== RETURNED ERROR (STDERR) ===',
        errorLog,
        '',
        'You are the Auto-Correction (Self-Healing) engine of Zavorth.',
        'Your mission: provide ONE terminal command (Bash for Linux/WSL, or PowerShell for Windows) that fixes this environment issue or installs the missing dependency.',
        'If the error cannot be fixed by a simple command, or requires human interaction, answer only with "UNFIXABLE".',
        '',
        'RULES:',
        '1. Respond only with the raw command. No markdown formatting, no backticks, no explanatory text.',
        '2. The command must be safe and non-interactive (use -y or --force if installing).',
        '3. If it cannot be fixed, say UNFIXABLE.',
        '4. Do not use command chains, pipes, redirects, shell heredoc, or multiple steps.',
      ].join('\n');

      const response = await this.llm.chat([{ role: 'user', content: prompt }]);
      let output = (response.content || '').trim();

      if (!output || /UNFIXABLE/i.test(output)) {
        return null;
      }

      output = this.extractCommand(output);
      if (!this.isSafeProposedCommand(output)) {
        return null;
      }

      return output;
    } catch (error: unknown) {logger.error('Failure in SelfHealingService:', error);
      return null;
    }
  }

  private extractCommand(output: string): string {
    const fencedMatch = output.match(/```(?:[a-z0-9_-]+)?\s*([\s\S]*?)```/i);
    if (fencedMatch?.[1]) {
      return fencedMatch[1].trim();
    }

    const withoutFences = output
      .replace(/```(?:[a-z0-9_-]+)?/gi, '')
      .replace(/```/g, '')
      .trim();

    const lines = withoutFences
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);

    const commandLike = lines.find((line) => this.looksLikeCommand(line));
    if (commandLike) {
      return commandLike;
    }

    return withoutFences;
  }

  private looksLikeCommand(line: string): boolean {
    if (!line) {
      return false;
    }

    if (/^(here\s+is|following|command:|explanation:|note:|observation:)/i.test(line)) {
      return false;
    }

    return (
      /^(npm|pnpm|yarn|node|npx|git|bash|sh|pwsh|powershell|python|pip|apt|apt-get|brew|winget|choco|docker|wsl|mkdir|rm|mv|cp|sed|echo|cat|chmod|chown|curl|wget)\b/i.test(
        line,
      ) || /[><|&;]/.test(line)
    );
  }

  private isSafeProposedCommand(command: string): boolean {
    const trimmed = String(command || '').trim();
    if (!trimmed) {
      return false;
    }

    if (/[\r\n]/.test(trimmed)) {
      return false;
    }

    if (/&&|\|\||[;|><`]/.test(trimmed)) {
      return false;
    }

    return DangerousCommandBlocker.isSafe(trimmed);
  }
}
