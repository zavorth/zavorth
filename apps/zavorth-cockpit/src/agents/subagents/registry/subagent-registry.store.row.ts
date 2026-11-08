import type { Selectable } from "kysely";
import type { DB as ZavorthStateKyselyDatabase } from "../../../state/zavorth-state-db.generated.js";

export type SubagentRunSqliteRow = Selectable<ZavorthStateKyselyDatabase["subagent_runs"]>;
