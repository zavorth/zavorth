export { AvatarForge } from './AvatarForge';
export type { AvatarForgeProps } from './AvatarForge';

export { ProceduralAvatar, SidebarWorkingBallsBadge, renderAvatarSvg } from './ProceduralAvatar';
export type { AvatarMood, ProceduralAvatarProps } from './ProceduralAvatar';
export { resolveAvatarMoodForTool } from './resolveAvatarMoodForTool';
export type { ToolMoodContext } from './resolveAvatarMoodForTool';

export {
  AVATAR_PALETTE,
  AVATAR_SHAPE_IDS,
  buildAvatarSvg,
  buildBodyPath,
  fingerprintOf,
  hslToHex,
  isAvatarShapeId,
  isCoordinatorName,
  proposeAvatarName,
  resolveAvatarShape,
  seededRandom,
  shapeRadius,
  synthesizeAvatarDna,
  projectEyes,
  NEUTRAL_GAZE,
} from './avatarIdentity';
export type {
  AvatarDna,
  AvatarIdentityOverrides,
  AvatarPaletteId,
  AvatarPoint,
  AvatarShapeId,
  AvatarGaze,
  AvatarEyeProjection,
} from './avatarIdentity';

export { ChannelClusterAvatar } from './ChannelClusterAvatar';
export type { ChannelMemberAvatar, ChannelClusterAvatarProps } from './ChannelClusterAvatar';
