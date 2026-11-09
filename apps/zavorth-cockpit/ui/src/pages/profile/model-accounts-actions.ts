import * as SovereignModelActionsModule from "../../domains/identity/models/ModelAccountsActions.ts";

export type ModelAccountsActions = SovereignModelActionsModule.ModelAccountsActions;
export const createModelAccountsActions = (
  stateAccessor: Parameters<typeof SovereignModelActionsModule.createModelAccountsActions>[0],
) => SovereignModelActionsModule.createModelAccountsActions(stateAccessor);
