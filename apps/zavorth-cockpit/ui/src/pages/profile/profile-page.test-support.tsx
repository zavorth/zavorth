import * as SovereignProfilePageTestSupport from "../../domains/identity/profile/testing/ProfilePageTestSupport.tsx";

export type ProfilePageElement = SovereignProfilePageTestSupport.ProfilePageElement;
export const modelAccountProfile = SovereignProfilePageTestSupport.modelAccountProfile;
export const createConnectedContext = (
  req: Parameters<typeof SovereignProfilePageTestSupport.createConnectedContext>[0],
  usr?: Parameters<typeof SovereignProfilePageTestSupport.createConnectedContext>[1],
) => SovereignProfilePageTestSupport.createConnectedContext(req, usr);
export const mountProfilePage = (
  ctx: Parameters<typeof SovereignProfilePageTestSupport.mountProfilePage>[0],
) => SovereignProfilePageTestSupport.mountProfilePage(ctx);
