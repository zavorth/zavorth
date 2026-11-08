import { upsertSessionEntryCore } from "../../config/sessions/session-accessor.js";
import { withZavorthTestState } from "../../test-utils/zavorth-test-state.js";

export function seedSharingSession(
  sessionKey: string,
  sessionId: string,
  entry: Parameters<typeof upsertSessionEntryCore>[1] = {},
  agentId = "main",
) {
  return upsertSessionEntryCore({ agentId, sessionKey }, { updatedAt: 1, sessionId, ...entry });
}

export function createSharingState(initialize: () => unknown) {
  return (run: Parameters<typeof withZavorthTestState>[1]) =>
    withZavorthTestState({ scenario: "minimal", prepareProfileCatalog: true }, async (state) => {
      await initialize();
      await run(state);
    });
}
