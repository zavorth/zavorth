import * as SovereignAvatarService from "../../domains/identity/avatar/AvatarProcessingService.ts";

export const ProfileAvatarError = SovereignAvatarService.ProfileAvatarError;
export const processProfileAvatar = (file: Parameters<typeof SovereignAvatarService.processProfileAvatar>[0]) =>
  SovereignAvatarService.processProfileAvatar(file);
