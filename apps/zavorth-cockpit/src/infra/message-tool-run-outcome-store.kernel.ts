import type { Insertable } from "kysely";
import type { DB as ZavorthAgentKyselyDatabase } from "../state/zavorth-agent-db.generated.js";

export type MessageToolRunOutcomeInsert = Insertable<
  ZavorthAgentKyselyDatabase["message_tool_run_outcomes"]
>;
