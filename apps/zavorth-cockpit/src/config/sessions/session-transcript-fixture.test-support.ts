import { openZavorthAgentDatabase } from "../../state/zavorth-agent-db.js";
import { withZavorthTestState } from "../../test-utils/zavorth-test-state.js";
import type { ZavorthTestState } from "../../test-utils/zavorth-test-state.js";

export function transcriptScope(env: NodeJS.ProcessEnv, sessionId: string, storePath: string) {
  return { agentId: "main", env, sessionId, sessionKey: `agent:main:${sessionId}`, storePath };
}

export function withTranscriptDatabase<T>(
  sessionId: string,
  run: (fixture: {
    state: ZavorthTestState;
    database: ReturnType<typeof openZavorthAgentDatabase>;
    scope: ReturnType<typeof transcriptScope>;
  }) => Promise<T>,
) {
  return withZavorthTestState({ scenario: "minimal" }, (state) => {
    const database = openZavorthAgentDatabase({ agentId: "main", env: state.env });
    return run({ state, database, scope: transcriptScope(state.env, sessionId, database.path) });
  });
}
