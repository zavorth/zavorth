import type { AdapterConfig, ProtocolAdapter } from '../protocols/ProtocolAdapter.js';
import type {
  ChatMessage,
  LlmResponse,
  LlmStreamEvent,
  ProviderChatOptions,
  ToolDefinition
} from '../../domain/ports/ILanguageModelProvider.js';
import { spawn } from 'node:child_process';

interface StdioPayload {
  model: string;
  messages: Array<{ role: string; content: string }>;
  stream: boolean;
  max_tokens?: number;
  temperature?: number;
  [key: string]: unknown;
}

interface StdioParsed {
  content?: string;
  choices?: Array<{ message?: { content?: string }; finish_reason?: string }>;
  response?: string;
  usage?: { prompt_tokens?: number; input?: number; completion_tokens?: number; output?: number };
}

export class StdioAdapter implements ProtocolAdapter {
  public readonly protocolId = 'stdio';

  private resolveStdioCommand(config: AdapterConfig): { command: string; args: string[] } {
    const raw = String(config.stdioCommand ?? config.baseUrl ?? '').trim();
    const command = raw.startsWith('stdio://') ? raw.slice(8) : raw;
    const args = Array.isArray(config.stdioArgs) ? [...config.stdioArgs] : [];
    return { command: command || 'llama-cli', args };
  }

  private buildPayload(
    config: AdapterConfig,
    messages: ChatMessage[],
    _tools: ToolDefinition[] | undefined,
    options: ProviderChatOptions | undefined,
    stream: boolean
  ): string {
    const payload: StdioPayload = {
      model: options?.modelName ?? config.defaultModel,
      messages: messages.map((m) => ({ role: m.role, content: m.content ?? '' })),
      stream
    };
    if (options?.temperature !== undefined) {
      payload.temperature = options.temperature;
    }
    if (options?.maxTokens !== undefined) {
      payload.max_tokens = options.maxTokens;
    }
    if (config.extra) {
      Object.assign(payload, config.extra);
    }
    return JSON.stringify(payload);
  }

  private parseStdout(stdout: string): { content: string; finishReason: string } {
    const trimmed = stdout.trim();
    if (!trimmed) {
      return { content: '', finishReason: 'stop' };
    }
    try {
      const parsed = JSON.parse(trimmed) as StdioParsed;
      if (typeof parsed.content === 'string') {
        return { content: parsed.content, finishReason: 'stop' };
      }
      if (parsed.choices?.[0]?.message?.content) {
        return {
          content: parsed.choices[0].message.content,
          finishReason: parsed.choices[0].finish_reason || 'stop'
        };
      }
      if (typeof parsed.response === 'string') {
        return { content: parsed.response, finishReason: 'stop' };
      }
    } catch {
      return { content: trimmed, finishReason: 'stop' };
    }
    return { content: trimmed, finishReason: 'stop' };
  }

  async chat(
    config: AdapterConfig,
    messages: ChatMessage[],
    tools: ToolDefinition[] | undefined,
    options: ProviderChatOptions | undefined
  ): Promise<LlmResponse> {
    const { command, args } = this.resolveStdioCommand(config);
    const payload = this.buildPayload(config, messages, tools, options, false);
    const timeoutMs = options?.timeoutMs ?? 60000;
    return new Promise<LlmResponse>((resolve, reject) => {
      let stdout = '';
      let stderr = '';
      let settled = false;
      const child = spawn(command, args, {
        stdio: ['pipe', 'pipe', 'pipe'],
        env: { ...process.env, ...config.stdioEnv },
        cwd: config.cwd,
        shell: false
      });
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          child.kill();
          reject(new Error(`stdio process timed out after ${timeoutMs}ms: ${command}`));
        }
      }, timeoutMs);
      if (options?.signal) {
        if (options.signal.aborted) {
          settled = true;
          clearTimeout(timer);
          child.kill();
          reject(new Error('Operation aborted'));
          return;
        }
        options.signal.addEventListener(
          'abort',
          () => {
            if (!settled) {
              settled = true;
              clearTimeout(timer);
              child.kill();
              reject(new Error('Operation aborted'));
            }
          },
          { once: true }
        );
      }
      child.stdout?.on('data', (chunk: Buffer) => {
        stdout += chunk.toString('utf-8');
      });
      child.stderr?.on('data', (chunk: Buffer) => {
        stderr += chunk.toString('utf-8');
      });
      child.on('error', (err: Error) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          reject(new Error(`Failed to spawn stdio provider "${command}": ${err.message}`));
        }
      });
      child.on('close', (code: number | null) => {
        if (settled) {
          return;
        }
        settled = true;
        clearTimeout(timer);
        if (code !== 0 && code !== null && !stdout.trim()) {
          reject(new Error(`stdio process exited with code ${code}: ${stderr.trim() || 'Unknown error'}`));
          return;
        }
        const parsed = this.parseStdout(stdout);
        resolve({
          content: parsed.content || null,
          finishReason: parsed.finishReason,
          toolCalls: [],
          tokens: { input: 0, output: 0 },
          metadata: { providerNativeTokenStreaming: false, stdioCommand: command }
        });
      });
      child.stdin?.write(payload);
      child.stdin?.end();
    });
  }

  async *streamChat(
    config: AdapterConfig,
    messages: ChatMessage[],
    tools: ToolDefinition[] | undefined,
    options: ProviderChatOptions | undefined
  ): AsyncIterable<LlmStreamEvent> {
    const { command, args } = this.resolveStdioCommand(config);
    const payload = this.buildPayload(config, messages, tools, options, true);
    const timeoutMs = options?.timeoutMs ?? 60000;
    yield { type: 'start', accumulated: '', done: false };
    const child = spawn(command, args, {
      stdio: ['pipe', 'pipe', 'pipe'],
      env: { ...process.env, ...config.stdioEnv },
      cwd: config.cwd,
      shell: false
    });
    const timer = setTimeout(() => child.kill(), timeoutMs);
    if (options?.signal) {
      if (options.signal.aborted) {
        child.kill();
      } else {
        options.signal.addEventListener('abort', () => child.kill(), { once: true });
      }
    }
    child.stdin?.write(payload);
    child.stdin?.end();
    let accumulated = '';
    if (child.stdout) {
      for await (const chunk of child.stdout) {
        const text = chunk.toString('utf-8');
        if (!text) {
          continue;
        }
        accumulated += text;
        yield { type: 'delta', delta: text, accumulated, done: false };
      }
    }
    clearTimeout(timer);
    yield {
      type: 'done',
      accumulated,
      done: true,
      response: {
        content: accumulated || null,
        toolCalls: [],
        finishReason: 'stop',
        tokens: { input: 0, output: 0 },
        metadata: { providerNativeTokenStreaming: true, stdioCommand: command }
      }
    };
  }
}
