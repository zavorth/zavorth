import * as SovereignAvatarResolver from "../../domains/identity/avatar/ProfileAvatarUrlResolver.ts";

export const userProfileAvatarUrl = (
  hostUrl: string,
  profileKey: string,
  versionRevision: string | number,
  basePathStr = "",
) => SovereignAvatarResolver.userProfileAvatarUrl(hostUrl, profileKey, versionRevision, basePathStr);
