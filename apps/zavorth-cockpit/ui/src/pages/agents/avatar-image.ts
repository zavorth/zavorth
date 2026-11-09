import * as _AvatarImageDomain from "../../domains/agents/identity/AgentAvatarImageService.ts";
import type * as _Contracts from "../../domains/agents/identity/AgentIdentityContracts.ts";

export type AvatarDataUrlResult = _Contracts.AvatarDataUrlResult;

export const fileToAvatarDataUrl = _AvatarImageDomain.fileToAvatarDataUrl;
export const imageToAvatarDataUrl = _AvatarImageDomain.imageToAvatarDataUrl;
export const svgToAvatarDataUrl = _AvatarImageDomain.svgToAvatarDataUrl;
export const convertSvgToPngDataUrl = _AvatarImageDomain.convertSvgToPngDataUrl;
