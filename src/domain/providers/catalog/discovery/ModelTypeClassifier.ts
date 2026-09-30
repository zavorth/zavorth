import { sanitizeModelId } from '../ModelIdSanitizer.js';

export type DiscoveredModelType = 'chat' | 'embedding' | 'image' | 'audio' | 'video';

export type RawDiscoveredModel = {
  id?: string;
  name?: string;
  type?: DiscoveredModelType;
  modalities?: string[];
  owned_by?: string;
  architecture?: {
    modality?: string;
  };
};

/**
 * Infers the model modality from discovery payloads. Discovery endpoints are
 * inconsistent (some declare type/modalities, most only expose an id), so the
 * classifier probes declared metadata first and falls back to id heuristics
 * before defaulting to chat.
 */
export function classifyDiscoveredModelType(rawModel: RawDiscoveredModel): DiscoveredModelType {
  if (rawModel.type && ['chat', 'embedding', 'image', 'audio', 'video'].includes(rawModel.type)) {
    return rawModel.type;
  }

  if (Array.isArray(rawModel.modalities)) {
    const mods = rawModel.modalities.map((entry) => String(entry).toLowerCase());
    if (mods.includes('embedding') || mods.includes('text->embedding')) return 'embedding';
    if (mods.includes('image') || mods.includes('text->image') || mods.includes('image->image')) return 'image';
    if (mods.includes('audio') || mods.includes('text->audio') || mods.includes('audio->text')) return 'audio';
    if (mods.includes('video') || mods.includes('text->video')) return 'video';
    if (mods.includes('text') || mods.includes('text->text')) return 'chat';
  }

  if (rawModel.architecture?.modality) {
    const modality = String(rawModel.architecture.modality).toLowerCase();
    if (modality.includes('embedding')) return 'embedding';
    if (modality.includes('image')) return 'image';
    if (modality.includes('audio')) return 'audio';
    if (modality.includes('video')) return 'video';
  }

  const id = sanitizeModelId(String(rawModel.id || rawModel.name || '')).toLowerCase();
  const ownedBy = String(rawModel.owned_by || '').toLowerCase();

  if (id.includes('embed') || id.includes('embedding') || ownedBy.includes('embedding')) {
    return 'embedding';
  }
  if (id.includes('image') || id.includes('dall-e') || id.includes('flux') || id.includes('stable')) {
    return 'image';
  }
  if (id.includes('whisper') || id.includes('tts') || id.includes('audio') || id.includes('speech')) {
    return 'audio';
  }
  if (id.includes('sora') || id.includes('video') || id.includes('veo')) {
    return 'video';
  }
  return 'chat';
}
