import { createHash } from 'node:crypto';
import { AsyncLocalStorage } from 'node:async_hooks';
import type { ChatMessage, InlineData } from '../../domain/ports/ILanguageModelProvider.js';
import { isImageInlineData, messagesContainImages, buildImageNote } from './ImageInputRouter.js';
import { resolveConfiguredVisionTarget } from './VisionProviderResolution.js';
import {
  resolveAuxModel,
  type FailedAuxModelResolution,
} from '../auxiliary/AuxModelResolver.js';
import type { SelectionRequest, SelectionResult } from '../selection/index.js';
import { logger } from '../../../../logger.js';

export type VisionDescribeRequest = {
  readonly providerId: string;
  readonly modelId: string;
  readonly image: InlineData;
  readonly prompt: string;
};

export type VisionDescribeFn = (request: VisionDescribeRequest) => Promise<string>;

export type VisionTarget = {
  readonly providerId: string;
  readonly modelId: string;
};

export class VisionDescriberUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'VisionDescriberUnavailableError';
  }
}

export class VisionDescriptionError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'VisionDescriptionError';
  }
}

const DESCRIBER_PROMPT =
  'Describe this image in full detail for a text-only assistant: transcribe any visible ' +
  'text verbatim, describe the layout, subjects, colors, and any other facts needed to ' +
  'answer questions about the image. Be concise but complete.';

const MAX_CACHE_ENTRIES = 100;
const MAX_DESCRIPTION_TOKENS = 1024;
const DESCRIBE_TIMEOUT_MS = 60_000;

const descriptionContext = new AsyncLocalStorage<true>();

/**
 * True only inside the describer's own async chain. The delegator uses this to
 * avoid re-entering description when the describer calls a vision model that
 * itself carries image parts (recursion guard scoped to this async context, so
 * concurrent top-level chats are unaffected).
 */
export function isVisionDescriptionActive(): boolean {
  return descriptionContext.getStore() === true;
}

export interface ImageDescriberDeps {
  readonly env?: Record<string, string | undefined>;
  readonly describeFn?: VisionDescribeFn;
  readonly findVisionProvider?: () => { id: string } | null;
  readonly selectVisionModel?: (req: SelectionRequest) => SelectionResult;
}

function defaultDescribeFn(request: VisionDescribeRequest): Promise<string> {
  return describeViaHarness(request);
}

/**
 * Discovers the vision provider through the neutral image-operation
 * selection; null when no provider can serve the operation.
 */
function defaultFindVisionProvider(): { id: string } | null {
  const target = resolveConfiguredVisionTarget();
  return target ? { id: target.providerId } : null;
}

async function describeViaHarness(request: VisionDescribeRequest): Promise<string> {
  const { ProviderFactory } = await import('../adapters/ProviderFactory.js');
  const provider = ProviderFactory.create({
    providerName: request.providerId,
    modelName: request.modelId,
  });
  const response = await provider.chat(
    [{ role: 'user', content: request.prompt, inlineData: [request.image] }],
    undefined,
    {
      modelName: request.modelId,
      maxTokens: MAX_DESCRIPTION_TOKENS,
      timeoutMs: DESCRIBE_TIMEOUT_MS,
    },
  );
  return response.content ?? '';
}

export class ImageDescriberService {
  private readonly env: Record<string, string | undefined>;
  private readonly describeFn: VisionDescribeFn;
  private readonly findVisionProvider: () => { id: string } | null;
  private readonly selectVisionModel?: (req: SelectionRequest) => SelectionResult;
  private readonly cache = new Map<string, string>();

  constructor(deps: ImageDescriberDeps = {}) {
    this.env = deps.env ?? process.env;
    this.describeFn = deps.describeFn ?? defaultDescribeFn;
    this.findVisionProvider = deps.findVisionProvider ?? defaultFindVisionProvider;
    this.selectVisionModel = deps.selectVisionModel;
  }

  resolveTarget(): VisionTarget {
    const resolution = resolveAuxModel('vision', {
      env: this.env,
      findProvider: this.findVisionProvider,
      selectModel: this.selectVisionModel,
    });
    if (resolution.ok === false) {
      throw new VisionDescriberUnavailableError(unavailableMessage(resolution));
    }
    return {
      providerId: resolution.target.providerId,
      modelId: resolution.target.modelId,
    };
  }

  async describeImage(image: InlineData): Promise<string> {
    const target = this.resolveTarget();
    const cacheKey = hashImage(image);
    const cached = this.cache.get(cacheKey);
    if (cached !== undefined) {
      return cached;
    }
    let description: string;
    try {
      description = await descriptionContext.run(true, () =>
        this.describeFn({
          providerId: target.providerId,
          modelId: target.modelId,
          image,
          prompt: DESCRIBER_PROMPT,
        }),
      );
    } catch (error) {
      if (error instanceof VisionDescriberUnavailableError || error instanceof VisionDescriptionError) {
        throw error;
      }
      throw new VisionDescriptionError(
        `Vision describer call failed for provider "${target.providerId}" model "${target.modelId}".`,
        { cause: error },
      );
    }
    const trimmed = description.trim();
    if (!trimmed) {
      throw new VisionDescriptionError(
        `Vision describer returned an empty description for provider "${target.providerId}" model "${target.modelId}".`,
      );
    }
    this.store(cacheKey, trimmed);
    return trimmed;
  }

  async replaceImagesWithNotes(messages: ChatMessage[]): Promise<ChatMessage[]> {
    if (!messagesContainImages(messages)) {
      return messages;
    }
    const target = this.resolveTarget();
    const label = `${target.providerId}/${target.modelId}`;
    const converted: ChatMessage[] = [];
    for (const message of messages) {
      const images = (message.inlineData ?? []).filter(isImageInlineData);
      if (images.length === 0) {
        converted.push(message);
        continue;
      }
      const notes: string[] = [];
      for (const image of images) {
        const description = await this.describeImage(image);
        notes.push(buildImageNote(description, label));
      }
      const rest = (message.inlineData ?? []).filter((item) => !isImageInlineData(item));
      const base = message.content?.trim();
      const content = [...notes, base].filter(Boolean).join('\n\n');
      converted.push({
        ...message,
        content,
        inlineData: rest.length > 0 ? rest : undefined,
      });
    }
    logger.debug('[Vision] Replaced image parts with vision-describer notes.', {
      messageCount: converted.length,
      describer: label,
    });
    return converted;
  }

  private store(key: string, value: string): void {
    while (this.cache.size >= MAX_CACHE_ENTRIES) {
      const oldest = this.cache.keys().next();
      if (oldest.done) {
        break;
      }
      this.cache.delete(oldest.value);
    }
    this.cache.set(key, value);
  }
}

function unavailableMessage(failure: FailedAuxModelResolution): string {
  switch (failure.reason) {
    case 'env-provider-without-model':
      return (
        `ZAVORTH_VISION_PROVIDER is set to "${failure.providerId}" but no vision model ` +
        `resolved. Set ZAVORTH_VISION_MODEL to a vision-capable model id.`
      );
    case 'no-provider':
      return (
        'No vision-capable provider with a configured API key is available. ' +
        'Set ZAVORTH_VISION_PROVIDER/ZAVORTH_VISION_MODEL or configure a provider key ' +
        '(e.g. GEMINI_API_KEY, OPENAI_API_KEY, ANTHROPIC_API_KEY).'
      );
    case 'provider-without-model':
      return (
        `Vision provider "${failure.providerId}" has no default vision model. ` +
        `Set ZAVORTH_VISION_MODEL.`
      );
  }
}

function hashImage(image: InlineData): string {
  return createHash('sha1')
    .update(`${image.mimeType}\n${image.data}`)
    .digest('hex');
}

let sharedDescriber: ImageDescriberService | null = null;

export function getImageDescriber(): ImageDescriberService {
  sharedDescriber ??= new ImageDescriberService();
  return sharedDescriber;
}

export function setImageDescriberForTests(describer: ImageDescriberService | null): void {
  sharedDescriber = describer;
}
