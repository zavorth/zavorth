import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { beforeAll, afterAll, describe, expect, it } from '@jest/globals';

import { DesignGenerateTool } from '../../../../src/domain/ecosystem/tools/DesignGenerateTool.js';
import type { ChatMessage, ILlmProvider, LlmResponse } from '../../../../src/domain/providers/domain/ports/ILanguageModelProvider.ts.js';

class RecordingProvider implements ILlmProvider {
  public readonly name = 'fake-recording-provider';
  public readonly seenMessages: ChatMessage[] = [];

  public async chat(messages: ChatMessage[]): Promise<LlmResponse> {
    this.seenMessages.push(...messages);
    return {
      content: '<!doctype html><html><body><h1>Reference reproduced</h1></body></html>',
      toolCalls: [],
      finishReason: 'stop',
      tokens: { input: 100, output: 50 },
    };
  }
}

describe('DesignGenerateTool reference handling', () => {
  let fixtureDir: string;
  let referencePath: string;

  beforeAll(async () => {
    fixtureDir = await fs.mkdtemp(path.join(os.tmpdir(), 'zv-design-tool-'));
    referencePath = path.join(fixtureDir, 'reference-mock.png');
    await fs.writeFile(referencePath, Buffer.from('89504e470d0a1a0a', 'hex'));
  });

  afterAll(async () => {
    await fs.rm(fixtureDir, { recursive: true, force: true });
  });

  it('forwards a reference image to the provider and reports it in the result', async () => {
    const provider = new RecordingProvider();
    const tool = new DesignGenerateTool({ llmProvider: provider });

    const result = await tool.execute({
      prompt: 'Reproduce the attached mock',
      reference_path: referencePath,
    });

    const userMessage = provider.seenMessages.find((message) => message.role === 'user');
    expect(userMessage?.inlineData).toHaveLength(1);
    expect(userMessage?.inlineData?.[0]?.mimeType).toBe('image/png');
    expect(userMessage?.content).toContain('visual reference image');
    expect(result).toContain('**Reference**: `image/png`');
  });

  it('fails loudly when a reference path is missing', async () => {
    const provider = new RecordingProvider();
    const tool = new DesignGenerateTool({ llmProvider: provider });

    await expect(tool.execute({
      prompt: 'Reproduce the attached mock',
      reference_path: path.join(fixtureDir, 'does-not-exist.png'),
    })).rejects.toThrow(/Reference image not found/);
  });
});
