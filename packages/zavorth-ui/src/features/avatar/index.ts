/*
 * The assistant's face.
 *
 * One renderer, one picker, one set of values. A host imports these two and
 * the assistant looks the same in every surface it appears in.
 */

export { AssistantAvatar, AVATAR_TONE_COUNT } from './AssistantAvatar';
export type { AssistantAvatarProps, AssistantAvatarSize } from './AssistantAvatar';

export { AssistantAvatarPicker } from './AssistantAvatarPicker';
export type {
  AssistantAvatarImageOption,
  AssistantAvatarPickerProps,
  AssistantAvatarTabId,
} from './AssistantAvatarPicker';

export { AVATAR_EMOJI } from './avatarEmoji';

export {
  AVATAR_PRESETS,
  AVATAR_PRESET_IDS,
  findAvatarPreset,
} from './avatarPresets';
export type { AvatarPreset } from './avatarPresets';

export {
  ASSISTANT_AVATAR_PREFIXES,
  assistantAvatarInitials,
  avatarToneIndex,
  parseAssistantAvatarValue,
} from './avatarValue';
export type {
  AssistantAvatarKind,
  ParsedAssistantAvatar,
} from './avatarValue';
