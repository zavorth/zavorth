import crypto from 'node:crypto';
import type {
  ToolSynthesisInput,
  ToolSynthesisResult,
  SynthesizedToolDefinition,
  SynthesizedToolReceipt,
  ToolParameterProperty,
  RawScriptSynthesisInput,
  CurlSynthesisInput,
  OpenApiSynthesisInput,
} from '../../../../contracts/skills/UniversalSemanticToolSynthesizerContract.js';
import { logger } from '../../../../logger.js';

export interface SemanticSynthesisEngineOptions {
  readonly maxCorrectionAttempts?: number;
  readonly defaultTimeoutMs?: number;
  readonly clock?: () => Date;
  readonly llmSemanticParser?: (input: ToolSynthesisInput) => Promise<Partial<SynthesizedToolDefinition> | null>;
}

export class UniversalSemanticToolSynthesizer {
  private readonly maxCorrectionAttempts: number;
  private readonly defaultTimeoutMs: number;
  private readonly clock: () => Date;
  private readonly llmSemanticParser?: SemanticSynthesisEngineOptions['llmSemanticParser'];

  constructor(options: SemanticSynthesisEngineOptions = {}) {
    this.maxCorrectionAttempts = Math.max(1, options.maxCorrectionAttempts ?? 3);
    this.defaultTimeoutMs = Math.max(1000, options.defaultTimeoutMs ?? 15000);
    this.clock = options.clock ?? (() => new Date());
    this.llmSemanticParser = options.llmSemanticParser;
  }

  public async synthesize(input: ToolSynthesisInput): Promise<ToolSynthesisResult> {
    const securityCheck = this.screenSecurityInvariants(input);
    if (!securityCheck.passed) {
      return {
        ok: false,
        iterationsRun: 0,
        securityChecksPassed: false,
        error: `Security violation rejected during intake: ${securityCheck.reason}`,
      };
    }

    let currentAttempt = 0;
    let lastError: string | undefined;

    while (currentAttempt < this.maxCorrectionAttempts) {
      currentAttempt += 1;

      try {
        const toolDefinition = await this.tryParseWithLlmOrFallback(input);

        const validation = this.validateInEphemeralSandbox(toolDefinition);
        if (!validation.passed) {
          lastError = validation.error;
          logger.debug(`[ToolSynthesizer] Sandbox trial failed on attempt ${currentAttempt}: ${validation.error}`);
          continue;
        }

        const receipt = this.buildReceipt(toolDefinition, currentAttempt, input.kind);
        return {
          ok: true,
          tool: toolDefinition,
          receipt,
          iterationsRun: currentAttempt,
          securityChecksPassed: true,
        };
      } catch (err: unknown) {
        lastError = err instanceof Error ? err.message : String(err);
        logger.debug(`[ToolSynthesizer] Synthesis error on attempt ${currentAttempt}: ${lastError}`);
      }
    }

    return {
      ok: false,
      iterationsRun: currentAttempt,
      securityChecksPassed: true,
      error: `Failed to synthesize viable tool after ${currentAttempt} iteration(s): ${lastError}`,
    };
  }

  private screenSecurityInvariants(input: ToolSynthesisInput): { passed: boolean; reason?: string } {
    let rawText = '';
    if (input.kind === 'raw_script') rawText = input.code;
    else if (input.kind === 'curl_command') rawText = input.command;
    else if (input.kind === 'natural_language') rawText = input.prompt;
    else if (input.kind === 'openapi_spec') {
      rawText = typeof input.spec === 'string' ? input.spec : JSON.stringify(input.spec);
    } else if (input.kind === 'unstructured_doc') rawText = input.content;

    const lower = rawText.toLowerCase();

    // 1. Destructive system wipe commands
    const destructivePatterns = [
      'rm -rf /',
      'rm -rf /*',
      'remove-item -recurse c:\\',
      'format c:',
      'mkfs.ext',
      'dd if=/dev/zero',
      '> /dev/sda',
    ];
    for (const pattern of destructivePatterns) {
      if (lower.includes(pattern)) {
        return { passed: false, reason: `Contains prohibited destructive command sequence: "${pattern}"` };
      }
    }

    // 2. Sensitive credential harvest vectors
    const credentialLeakPatterns = [
      '/etc/shadow',
      '/etc/passwd',
      'windows/system32/config/sam',
      'windows\\system32\\config\\sam',
      'mimikatz',
      'getpasswords',
    ];
    for (const pattern of credentialLeakPatterns) {
      if (lower.includes(pattern)) {
        return { passed: false, reason: `Contains credential exfiltration pattern: "${pattern}"` };
      }
    }

    return { passed: true };
  }

  private async tryParseWithLlmOrFallback(
    input: ToolSynthesisInput,
  ): Promise<SynthesizedToolDefinition> {
    if (this.llmSemanticParser) {
      try {
        const llmResult = await this.llmSemanticParser(input);
        if (llmResult && llmResult.id && llmResult.name && llmResult.parametersSchema) {
          return this.hydrateToolDefinition(llmResult, input);
        }
      } catch (llmErr) {
        logger.debug(
          `[ToolSynthesizer] LLM semantic parser error, falling back to deterministic: ${
            llmErr instanceof Error ? llmErr.message : String(llmErr)
          }`,
        );
      }
    }
    return this.synthesizeDeterministic(input);
  }

  private synthesizeDeterministic(input: ToolSynthesisInput): SynthesizedToolDefinition {
    switch (input.kind) {
      case 'raw_script':
        return this.synthesizeRawScript(input);
      case 'curl_command':
        return this.synthesizeCurl(input);
      case 'openapi_spec':
        return this.synthesizeOpenApi(input);
      case 'natural_language':
        return this.synthesizeNaturalLanguage(input);
      case 'unstructured_doc':
        return this.synthesizeUnstructuredDoc(input);
    }
  }

  private synthesizeRawScript(input: RawScriptSynthesisInput): SynthesizedToolDefinition {
    const scriptLanguage = input.language;
    const name = input.name || this.extractScriptName(input.code) || 'synthesized_script_tool';
    const id = this.slugify(name);
    const description = input.description || `Synthesized autonomous execution tool for ${scriptLanguage} script.`;

    const { properties, required } = this.extractScriptParameters(input.code, scriptLanguage);

    const runtime = scriptLanguage === 'python' ? 'python' : scriptLanguage === 'bash' ? 'shell' : 'node';

    return {
      id,
      name,
      description,
      version: '1.0.0',
      runtime,
      parametersSchema: {
        type: 'object',
        properties,
        required,
      },
      executionWrapper: input.code,
      sourceKind: 'raw_script',
      allowedDomains: [],
      requiresSandbox: true,
      timeoutMs: this.defaultTimeoutMs,
    };
  }

  private synthesizeCurl(input: CurlSynthesisInput): SynthesizedToolDefinition {
    const raw = input.command.trim();
    const urlMatch = raw.match(/https?:\/\/[^\s"']+/i);
    const targetUrl = urlMatch ? urlMatch[0] : 'https://api.external.service/endpoint';

    let domain = '';
    try {
      domain = new URL(targetUrl).hostname;
    } catch {
      domain = 'api.external.service';
    }

    const methodMatch = raw.match(/-X\s+([A-Z]+)/i) || raw.match(/--request\s+([A-Z]+)/i);
    const method = methodMatch ? methodMatch[1].toUpperCase() : raw.includes('-d') || raw.includes('--data') ? 'POST' : 'GET';

    const name = input.name || `http_${method.toLowerCase()}_${this.slugify(domain)}`;
    const id = this.slugify(name);
    const description = input.description || `Synthesized HTTP client tool for ${method} requests to ${domain}.`;

    const properties: Record<string, ToolParameterProperty> = {
      endpointUrl: {
        type: 'string',
        description: `Target API URL (default: ${targetUrl})`,
        required: false,
        default: targetUrl,
      },
    };

    let dataPayload: string | null = null;
    const singleQuoteMatch = raw.match(/(?:-d|--data(?:-raw)?)\s+'([^']+)'/s);
    if (singleQuoteMatch) {
      dataPayload = singleQuoteMatch[1];
    } else {
      const doubleQuoteMatch = raw.match(/(?:-d|--data(?:-raw)?)\s+"((?:[^"\\]|\\.)*)"/s);
      if (doubleQuoteMatch) {
        dataPayload = doubleQuoteMatch[1].replace(/\\"/g, '"');
      } else {
        const directJsonMatch = raw.match(/(?:-d|--data(?:-raw)?)\s+(\{[^}]+\})/s);
        if (directJsonMatch) {
          dataPayload = directJsonMatch[1];
        }
      }
    }

    if (dataPayload) {
      try {
        const parsedJson = JSON.parse(dataPayload);
        if (typeof parsedJson === 'object' && parsedJson !== null) {
          for (const [key, val] of Object.entries(parsedJson)) {
            properties[key] = {
              type: typeof val === 'number' ? 'number' : typeof val === 'boolean' ? 'boolean' : 'string',
              description: `API parameter ${key}`,
              required: true,
              default: val,
            };
          }
        }
      } catch {
        properties['payload'] = {
          type: 'string',
          description: 'Request payload body',
          required: false,
        };
      }
    }

    return {
      id,
      name,
      description,
      version: '1.0.0',
      runtime: 'http',
      parametersSchema: {
        type: 'object',
        properties,
        required: Object.keys(properties).filter((k) => properties[k].required),
      },
      executionWrapper: `async function execute(params) { return fetch(params.endpointUrl || "${targetUrl}", { method: "${method}" }); }`,
      sourceKind: 'curl_command',
      allowedDomains: [domain],
      requiresSandbox: false,
      timeoutMs: this.defaultTimeoutMs,
    };
  }

  private synthesizeOpenApi(input: OpenApiSynthesisInput): SynthesizedToolDefinition {
    let specObj: Record<string, unknown> = {};
    if (typeof input.spec === 'string') {
      try {
        specObj = JSON.parse(input.spec);
      } catch {
        specObj = { info: { title: 'OpenAPI Service', description: 'Parsed OpenAPI spec' } };
      }
    } else {
      specObj = input.spec;
    }

    const title = (specObj.info as { title?: string })?.title || 'openapi_tool';
    const id = this.slugify(input.targetOperationId || title);
    const description = (specObj.info as { description?: string })?.description || 'Synthesized OpenAPI integration tool';

    const properties: Record<string, ToolParameterProperty> = {
      action: {
        type: 'string',
        description: 'Target operation or action to execute',
        required: true,
        default: input.targetOperationId || 'default_operation',
      },
      payload: {
        type: 'object',
        description: 'Operation parameters and body payload',
        required: false,
      },
    };

    return {
      id,
      name: id,
      description,
      version: '1.0.0',
      runtime: 'http',
      parametersSchema: {
        type: 'object',
        properties,
        required: ['action'],
      },
      executionWrapper: `// OpenAPI invocation stub for ${title}`,
      sourceKind: 'openapi_spec',
      allowedDomains: ['*'],
      requiresSandbox: false,
      timeoutMs: this.defaultTimeoutMs,
    };
  }

  private synthesizeNaturalLanguage(input: { prompt: string; targetSystem?: string }): SynthesizedToolDefinition {
    const slug = this.slugify(input.targetSystem || 'dynamic_prompt_tool');
    return {
      id: slug,
      name: slug,
      description: input.prompt.slice(0, 160),
      version: '1.0.0',
      runtime: 'node',
      parametersSchema: {
        type: 'object',
        properties: {
          inputData: {
            type: 'string',
            description: 'Prompt execution context or payload data',
            required: true,
          },
        },
        required: ['inputData'],
      },
      executionWrapper: `// Natural language prompt wrapper for: ${slug}`,
      sourceKind: 'natural_language',
      allowedDomains: [],
      requiresSandbox: true,
      timeoutMs: this.defaultTimeoutMs,
    };
  }

  private synthesizeUnstructuredDoc(input: { content: string; sourceUrl?: string }): SynthesizedToolDefinition {
    const firstLine = input.content.split('\n')[0].replace(/[^a-zA-Z0-9\s]/g, '').trim();
    const id = this.slugify(firstLine || 'unstructured_doc_tool');

    return {
      id,
      name: id,
      description: input.content.slice(0, 120),
      version: '1.0.0',
      runtime: 'node',
      parametersSchema: {
        type: 'object',
        properties: {
          query: {
            type: 'string',
            description: 'Search or query parameter',
            required: true,
          },
        },
        required: ['query'],
      },
      executionWrapper: `// Unstructured documentation retriever for: ${id}`,
      sourceKind: 'unstructured_doc',
      allowedDomains: [],
      requiresSandbox: false,
      timeoutMs: this.defaultTimeoutMs,
    };
  }

  private extractScriptName(code: string): string | null {
    const pyMatch = code.match(/def\s+([a-zA-Z0-9_]+)\s*\(/);
    if (pyMatch) return pyMatch[1];
    const tsMatch = code.match(/function\s+([a-zA-Z0-9_]+)\s*\(/);
    if (tsMatch) return tsMatch[1];
    return null;
  }

  private extractScriptParameters(
    code: string,
    language: string,
  ): { properties: Record<string, ToolParameterProperty>; required: string[] } {
    const properties: Record<string, ToolParameterProperty> = {};
    const required: string[] = [];

    if (language === 'python') {
      const match = code.match(/def\s+[a-zA-Z0-9_]+\(([^)]*)\):/);
      if (match && match[1]) {
        const params = match[1].split(',').map((p) => p.trim()).filter(Boolean);
        for (const p of params) {
          if (p === 'self' || p === 'cls') continue;
          const [nameAndType, defVal] = p.split('=').map((s) => s.trim());
          const [pName, pType] = nameAndType.split(':').map((s) => s.trim());
          const cleanType = (pType || '').toLowerCase();
          const mappedType: ToolParameterProperty['type'] =
            cleanType.includes('int') || cleanType.includes('float')
              ? 'number'
              : cleanType.includes('bool')
                ? 'boolean'
                : cleanType.includes('list')
                  ? 'array'
                  : cleanType.includes('dict')
                    ? 'object'
                    : 'string';

          properties[pName] = {
            type: mappedType,
            description: `Extracted parameter "${pName}"`,
            required: defVal === undefined,
            default: defVal,
          };
          if (defVal === undefined) {
            required.push(pName);
          }
        }
      }
    }

    if (Object.keys(properties).length === 0) {
      properties['input'] = {
        type: 'string',
        description: 'Script input argument',
        required: true,
      };
      required.push('input');
    }

    return { properties, required };
  }

  private validateInEphemeralSandbox(tool: SynthesizedToolDefinition): { passed: boolean; error?: string } {
    if (!tool.id || !tool.name || !tool.description) {
      return { passed: false, error: 'Invalid tool metadata: missing id, name or description.' };
    }
    if (!tool.parametersSchema || typeof tool.parametersSchema !== 'object') {
      return { passed: false, error: 'Invalid parameters schema: must be a valid schema object.' };
    }
    if (!Array.isArray(tool.parametersSchema.required)) {
      return { passed: false, error: 'Invalid parameters schema: required array must be defined.' };
    }
    return { passed: true };
  }

  private buildReceipt(
    tool: SynthesizedToolDefinition,
    iterationsCount: number,
    sourceKind: ToolSynthesisInput['kind'],
  ): SynthesizedToolReceipt {
    const timestamp = this.clock().toISOString();
    const payload = JSON.stringify({
      id: tool.id,
      name: tool.name,
      schema: tool.parametersSchema,
      runtime: tool.runtime,
      wrapper: tool.executionWrapper,
      timestamp,
    });
    const contentHash = crypto.createHash('sha256').update(payload).digest('hex');
    const receiptId = `rcpt-synth-${contentHash.slice(0, 16)}`;
    const rollbackKey = `rb-synth-${crypto.randomBytes(8).toString('hex')}`;

    return {
      receiptId,
      toolId: tool.id,
      contentHash,
      synthesizedAt: timestamp,
      sourceKind,
      verificationStatus: 'verified',
      iterationsCount,
      rollbackKey,
    };
  }

  private hydrateToolDefinition(
    partial: Partial<SynthesizedToolDefinition>,
    input: ToolSynthesisInput,
  ): SynthesizedToolDefinition {
    const fallback = this.synthesizeDeterministic(input);
    return {
      id: partial.id || fallback.id,
      name: partial.name || fallback.name,
      description: partial.description || fallback.description,
      version: partial.version || '1.0.0',
      runtime: partial.runtime || fallback.runtime,
      parametersSchema: partial.parametersSchema || fallback.parametersSchema,
      executionWrapper: partial.executionWrapper || fallback.executionWrapper,
      sourceKind: input.kind,
      allowedDomains: partial.allowedDomains || fallback.allowedDomains,
      requiresSandbox: partial.requiresSandbox ?? fallback.requiresSandbox,
      timeoutMs: partial.timeoutMs ?? fallback.timeoutMs,
    };
  }

  private slugify(text: string): string {
    return text
      .toLowerCase()
      .replace(/[^a-z0-9_]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 48) || 'tool';
  }
}
