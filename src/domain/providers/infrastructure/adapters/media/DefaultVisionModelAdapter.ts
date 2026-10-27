import fs from 'node:fs';
import { logger } from '../../../../../logger.js';
import type { IVisionModelAdapter } from '../../../domain/ports/IVisionDistillerEngine.js';
import {
  resolveConfiguredVisionProvider,
  resolveConfiguredVisionTarget,
} from '../../vision/VisionProviderResolution.js';

/**
 * Vision adapter backed by the central provider system. Any provider
 * configured for the 'image' operation serves distillation requests; there is
 * no vendor-specific transport here.
 */
export class DefaultVisionModelAdapter implements IVisionModelAdapter {
  public readonly id = 'universal_vision_model';

  public isAvailable(): boolean {
    return resolveConfiguredVisionTarget() !== null;
  }

  public async describeImage(
    image: string | Buffer,
    mimeType: string,
    promptHint?: string,
  ): Promise<string> {
    const target = await resolveConfiguredVisionProvider();
    if (!target) {
      throw new Error('No multimodal vision provider configured in the environment.');
    }

    let data: Buffer;
    if (Buffer.isBuffer(image)) {
      data = image;
    } else if (typeof image === 'string') {
      data = fs.existsSync(image) ? fs.readFileSync(image) : Buffer.from(image, 'base64');
    } else {
      throw new Error('Invalid image payload: expected Buffer or string.');
    }

    const prompt = promptHint || 'Analyze this image in detail. Describe visual layout, text, tables, and objects.';
    logger.info(`[VisionAdapter] Distilling visual semantics via provider "${target.providerId}"`);
    const response = await target.provider.chat(
      [
        {
          role: 'user',
          content: prompt,
          inlineData: [{ mimeType, data: data.toString('base64') }],
        },
      ],
      undefined,
      { modelName: target.modelId, maxTokens: 2048 },
    );
    return response.content ?? '';
  }
}
