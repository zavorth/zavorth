import path from 'node:path';
import fs from 'node:fs';
import type {
  AutonomousSelfHealingContext,
  CognitiveSelfHealingSynthesizer,
} from './AutonomousSelfHealingCoordinator.js';
import type { SelfHealingDiagnostic } from './SelfModCanaryMonitor.js';
import type { SandboxValidationChange } from '../self-modification/SelfModificationValidationSandbox.js';
import { ProviderFactory } from '../../../providers/infrastructure/adapters/ProviderFactory.js';
import type { ILlmProvider, ChatMessage } from '../../../providers/domain/ports/ILanguageModelProvider.js';
import { getRuntimeCompositionRoot } from '../../../execution/infrastructure/agent/RuntimeCompositionRoot.js';
import { logger } from '../../../../logger.js';
import { asErrorLike } from '../../../../utils/errorLike.js';

export interface LlmChatLikeClient {
  chat(messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>): Promise<{ content?: string | null }>;
}

export interface LlmCognitiveSelfHealingSynthesizerOptions {
  readonly client?: LlmChatLikeClient;
  readonly provider?: ILlmProvider;
  readonly modelHint?: string;
  readonly projectRoot?: string;
}

const SYSTEM_SELF_HEAL_PROMPT = [
  'You are Zavorth Autonomous Self-Healing Engineer.',
  'Your mission is to inspect the reported canary monitoring failure, error stack traces, and affected files,',
  'and synthesize exact, clean, fully working code patches that resolve the failure without side effects.',
  '',
  'CRITICAL INSTRUCTIONS:',
  '1. Return ONLY the repaired source code block for each affected file.',
  '2. Do NOT include markdown prose, bash scripts, diffs, or JSON analysis inside code blocks.',
  '3. Tag each code block with the language (typescript or javascript) and the exact relative file path, for example:',
  '   ```typescript path/to/file.ts',
  '   // complete repaired code',
  '   ```',
  '4. Provide complete, unbroken code (no placeholders or omitted sections).',
  '5. Keep fixes focused, concise, and minimal: fix the root cause and provide defensive fallbacks. Do not generate large speculative mock frameworks.',
  '6. Ensure strict typing, valid TypeScript syntax, zero compilation errors, and zero regression.',
].join('\n');

const NON_CODE_LANGUAGES = new Set([
  'markdown',
  'md',
  'bash',
  'sh',
  'shell',
  'zsh',
  'json',
  'yaml',
  'yml',
  'text',
  'txt',
  'diff',
]);

export function createDefaultCognitiveSelfHealingSynthesizer(
  options: LlmCognitiveSelfHealingSynthesizerOptions = {},
): CognitiveSelfHealingSynthesizer {
  const projectRoot = options.projectRoot || process.cwd();

  return async (
    diagnostic: SelfHealingDiagnostic,
    context: AutonomousSelfHealingContext,
  ): Promise<{ readonly changes: readonly SandboxValidationChange[]; readonly explanation?: string }> => {
    let client = options.client;
    if (!client && options.provider) {
      client = {
        chat: async (messages) => {
          const chatMessages: ChatMessage[] = messages.map((m) => ({
            role: m.role,
            content: m.content,
          }));
          const resp = await options.provider!.chat(chatMessages);
          return { content: resp.content };
        },
      };
    }
    if (!client) {
      try {
        const engine = getRuntimeCompositionRoot('governance').getLlmRuntimeService();
        client = {
          chat: async (messages) => {
            const chatMessages: ChatMessage[] = messages.map((m) => ({
              role: m.role,
              content: m.content,
            }));
            const resp = await engine.chat(chatMessages);
            return { content: resp.content };
          },
        };
      } catch (err: unknown) {
        logger.warn(
          `[LlmCognitiveSelfHealingSynthesizer] Failed to resolve LlmRuntimeService from composition root: ${
            asErrorLike(err).message
          }`,
        );
      }
    }
    if (!client) {
      try {
        const provider = ProviderFactory.create();
        client = {
          chat: async (messages) => {
            const chatMessages: ChatMessage[] = messages.map((m) => ({
              role: m.role,
              content: m.content,
            }));
            const resp = await provider.chat(chatMessages);
            return { content: resp.content };
          },
        };
      } catch (providerErr: unknown) {
        logger.warn(
          `[LlmCognitiveSelfHealingSynthesizer] Failed to resolve ProviderFactory provider: ${
            asErrorLike(providerErr).message
          }`,
        );
      }
    }

    if (!client || typeof client.chat !== 'function') {
      throw new Error('No LLM client available to perform autonomous self-healing synthesis.');
    }

    // Build the diagnostic payload
    const filesContext: string[] = [];
    if (diagnostic.modifiedFiles && diagnostic.modifiedFiles.length > 0) {
      for (const filePath of diagnostic.modifiedFiles) {
        const absPath = path.isAbsolute(filePath) ? filePath : path.resolve(projectRoot, filePath);
        const relPath = path.relative(projectRoot, absPath).replace(/\\/g, '/');
        let code = diagnostic.failedCode?.[relPath] || diagnostic.failedCode?.[absPath];
        if (!code && fs.existsSync(absPath)) {
          try {
            code = fs.readFileSync(absPath, 'utf8');
          } catch (error) {
            logger.warn('[self-healing] failed to read diagnostic file', { path: relPath, error: error instanceof Error ? error.message : String(error) });
          }
        }
        if (code) {
          filesContext.push(`File: ${relPath}\n\`\`\`typescript\n${code}\n\`\`\``);
        }
      }
    }

    const userPrompt = [
      `Self-Modification Incident ID: ${context.incidentId} (Attempt ${context.attempt} of ${context.maxAttempts})`,
      `Preview ID: ${diagnostic.previewId}`,
      `Canary Failure Reason: ${diagnostic.reason}`,
      diagnostic.errors && diagnostic.errors.length > 0
        ? `Error Details / Stack Traces:\n${diagnostic.errors.join('\n')}`
        : '',
      filesContext.length > 0
        ? `Affected Files & Code:\n${filesContext.join('\n\n')}`
        : '',
      '',
      'Please provide the minimal, fully working repaired code for the affected file(s). Fix the root cause with safe defensive fallbacks, keep the file concise (under 25 lines), and return ONLY the code block.',
    ].filter(Boolean).join('\n\n');

    logger.info(`[LlmCognitiveSelfHealingSynthesizer] Prompting LLM for self-healing synthesis (incident: ${context.incidentId}, attempt: ${context.attempt})`);

    const response = await client.chat([
      { role: 'system', content: SYSTEM_SELF_HEAL_PROMPT },
      { role: 'user', content: userPrompt },
    ]);

    const content = response.content || '';
    if (!content.trim()) {
      throw new Error('LLM returned empty completion for self-healing synthesis.');
    }

    // Parse code blocks with paths
    const changes: SandboxValidationChange[] = [];
    const codeBlockRegex = /```([a-zA-Z0-9_-]+)?(?:\s+([^\n\r]+))?\r?\n([\s\S]*?)```/g;
    let match: RegExpExecArray | null;

    type ExtractedBlock = {
      lang: string;
      header: string;
      code: string;
      isLikelyCode: boolean;
    };
    const extractedBlocks: ExtractedBlock[] = [];

    while ((match = codeBlockRegex.exec(content)) !== null) {
      const lang = (match[1] || '').trim().toLowerCase();
      const header = (match[2] || '').trim();
      const rawCode = match[3] || '';
      if (!rawCode.trim()) continue;

      if (NON_CODE_LANGUAGES.has(lang)) {
        continue;
      }

      const looksLikeJsTs =
        ['javascript', 'js', 'typescript', 'ts', 'tsx', 'jsx'].includes(lang) ||
        rawCode.includes('export ') ||
        rawCode.includes('import ') ||
        rawCode.includes('function ') ||
        rawCode.includes('class ') ||
        rawCode.includes('const ') ||
        rawCode.includes('let ');

      extractedBlocks.push({
        lang,
        header,
        code: rawCode.trim(),
        isLikelyCode: looksLikeJsTs,
      });
    }

    // Filter to blocks that are actually source code
    const codeCandidates = extractedBlocks.filter((b) => b.isLikelyCode);

    for (const block of codeCandidates) {
      let targetRelPath = block.header;

      // Try matching header with modified files
      if (diagnostic.modifiedFiles && diagnostic.modifiedFiles.length > 0) {
        const found = diagnostic.modifiedFiles.find((f) => {
          const rel = path.isAbsolute(f)
            ? path.relative(projectRoot, f).replace(/\\/g, '/')
            : f.replace(/\\/g, '/');
          const base = path.basename(rel);
          return block.header.includes(rel) || block.header.includes(base);
        });

        if (found) {
          targetRelPath = path.isAbsolute(found)
            ? path.relative(projectRoot, found).replace(/\\/g, '/')
            : found.replace(/\\/g, '/');
        } else if (!targetRelPath || targetRelPath.includes(' ') || !targetRelPath.includes('.')) {
          const first = diagnostic.modifiedFiles[0];
          targetRelPath = path.isAbsolute(first)
            ? path.relative(projectRoot, first).replace(/\\/g, '/')
            : first.replace(/\\/g, '/');
        }
      } else if (!targetRelPath || targetRelPath.includes(' ') || !targetRelPath.includes('.')) {
        targetRelPath = 'repaired-component.ts';
      }

      // Strip any accidental markdown header or fence artifacts if present
      let cleanCode = block.code.trim();
      cleanCode = cleanCode.replace(/^```[a-zA-Z0-9_-]*\r?\n/, '').replace(/\r?\n```$/, '').trim();
      if (cleanCode.startsWith('# ') || cleanCode.startsWith('## ')) {
        const lines = cleanCode.split('\n');
        while (lines.length > 0 && (lines[0].startsWith('#') || !lines[0].trim())) {
          lines.shift();
        }
        cleanCode = lines.join('\n').trim();
      }

      logger.info(`[LlmCognitiveSelfHealingSynthesizer] Extracted candidate code for ${targetRelPath} (${cleanCode.length} chars)`);

      changes.push({
        relativePath: targetRelPath,
        content: cleanCode,
      });
    }

    if (changes.length === 0) {
      // Fallback: if entire content looks like code without markdown blocks
      if (
        content.includes('export ') ||
        content.includes('function ') ||
        content.includes('const ') ||
        content.includes('class ')
      ) {
        const targetRelPath = diagnostic.modifiedFiles?.[0]
          ? path.isAbsolute(diagnostic.modifiedFiles[0])
            ? path.relative(projectRoot, diagnostic.modifiedFiles[0]).replace(/\\/g, '/')
            : diagnostic.modifiedFiles[0].replace(/\\/g, '/')
          : 'repaired-component.ts';

        changes.push({
          relativePath: targetRelPath,
          content: content.trim(),
        });
      } else {
        throw new Error('Unable to extract valid repaired code blocks from LLM completion.');
      }
    }

    return {
      changes,
      explanation: `Autonomous synthesis generated ${changes.length} patch(es) to resolve: ${diagnostic.reason}`,
    };
  };
}
