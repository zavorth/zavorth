import { createZavorthStateSchemaEnsurer } from "./zavorth-state-feature-schema-ensure.js";

export const ensureAgentProvenanceSchema = createZavorthStateSchemaEnsurer({
  table: "agent_provenance",
  operationLabel: "agent-provenance.schema.ensure",
});
