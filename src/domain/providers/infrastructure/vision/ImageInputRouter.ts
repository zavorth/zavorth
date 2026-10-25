import type { ChatMessage, InlineData } from '../../domain/ports/ILanguageModelProvider.js';
import { logger } from '../../../../logger.js';

export type ImageInputMode = 'auto' | 'native' | 'text';
export type ImageDelivery = 'native' | 'text';

const VALID_MODES: readonly ImageInputMode[] = ['auto', 'native', 'text'];

export function resolveImageInputMode(
  env: Record<string, string | undefined>,
): ImageInputMode {
  const raw = env['ZAVORTH_IMAGE_INPUT_MODE']?.trim().toLowerCase();
  if (!raw) {
    return 'auto';
  }
  if ((VALID_MODES as readonly string[]).includes(raw)) {
    return raw as ImageInputMode;
  }
  logger.warn(
    '[Vision] Invalid ZAVORTH_IMAGE_INPUT_MODE; falling back to auto.',
    { value: raw, allowed: [...VALID_MODES] },
  );
  return 'auto';
}

export function decideImageDelivery(
  mode: ImageInputMode,
  modelSupportsVision: boolean,
): ImageDelivery {
  if (mode === 'native') {
    return 'native';
  }
  if (mode === 'text') {
    return 'text';
  }
  return modelSupportsVision ? 'native' : 'text';
}

export function isImageInlineData(item: InlineData): boolean {
  return item.mimeType.toLowerCase().startsWith('image/');
}

export function messagesContainImages(messages: ChatMessage[]): boolean {
  return messages.some((message) => message.inlineData?.some(isImageInlineData) ?? false);
}

export interface ImageDeliveryPlan {
  mode: ImageInputMode;
  vision: boolean;
  delivery: ImageDelivery;
  /** Indexes of the messages carrying at least one image. */
  messagesWithImages: number[];
  /** Total image attachments present in the request. */
  imageCount: number;
  /** True when the whole request keeps images inline (single native call). */
  native: boolean;
}

/**
 * Classifies a multimodal request as a single delivery mode.
 *
 * The request is packed whole: either every image travels inline to one
 * vision-capable call, or the entire request falls back to describer notes.
 * Slicing images across calls is explicitly out of scope.
 */
export function planImageDelivery(
  messages: ChatMessage[],
  mode: ImageInputMode,
  modelSupportsVision: boolean,
): ImageDeliveryPlan {
  const messagesWithImages: number[] = [];
  let imageCount = 0;
  messages.forEach((message, index) => {
    const count = message.inlineData?.filter(isImageInlineData).length ?? 0;
    if (count > 0) {
      messagesWithImages.push(index);
      imageCount += count;
    }
  });
  const delivery = decideImageDelivery(mode, modelSupportsVision);
  return {
    mode,
    vision: modelSupportsVision,
    delivery,
    messagesWithImages,
    imageCount,
    native: delivery === 'native',
  };
}

export function buildImageNote(description: string, describerLabel: string): string {
  const trimmed = description.trim();
  return `[Image attached by the user. ${describerLabel} analyzed it and reported:\n${trimmed}]`;
}
