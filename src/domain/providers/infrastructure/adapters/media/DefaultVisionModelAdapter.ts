import fs from 'node:fs';
import { logger } from '../../../../../logger.js';
import type { IVisionModelAdapter } from '../../../domain/ports/IVisionDistillerEngine.js';
import { getBestProvider, callVisionProvider } from '../../../../../domain/providers/infrastructure/adapters/MultimodalProviderSelector.js';

export interface DefaultVisionModelAdapterOptions {
  preferredProviderId?: string;
}

export class DefaultVisionModelAdapter implements IVisionModelAdapter {
  public readonly id: string;
  private readonly preferredProviderId?: string;

  constructor(options: DefaultVisionModelAdapterOptions = {}) {
    this.preferredProviderId = options.preferredProviderId;
    this.id = options.preferredProviderId || 'auto_multimodal_vision';
  }

  public isAvailable(): boolean {
    const provider = getBestProvider('vision');
    return Boolean(provider && process.env[provider.apiKeyEnv]);
  }

  public async describeImage(
    image: string | Buffer,
    mimeType: string,
    promptHint?: string,
  ): Promise<string> {
    const provider = getBestProvider('vision');
    if (!provider) {
      throw new Error('No multimodal vision provider configured in the environment.');
    }

    const apiKey = process.env[provider.apiKeyEnv];
    if (!apiKey) {
      throw new Error(`API key for vision provider "${provider.id}" (${provider.apiKeyEnv}) is not set.`);
    }

    let base64Data: string;
    if (Buffer.isBuffer(image)) {
      base64Data = image.toString('base64');
    } else if (typeof image === 'string') {
      if (fs.existsSync(image)) {
        base64Data = fs.readFileSync(image).toString('base64');
      } else {
        base64Data = image;
      }
    } else {
      throw new Error('Invalid image payload: expected Buffer or string.');
    }

    const prompt = promptHint || 'Analyze this image in detail. Describe visual layout, text, tables, and objects.';
    logger.info(`[VisionAdapter] Distilling visual semantics via provider "${provider.id}"`);
    return await callVisionProvider(provider, base64Data, mimeType, prompt, apiKey);
  }
}
