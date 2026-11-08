import { VERSION } from "../version.js";
export { normalizeAcpProvenanceMode } from "@zavorth/acp-core/types";

/** ACP agent identity advertised during protocol initialization. */
export const ACP_AGENT_INFO = {
  name: "zavorth-acp",
  title: "Zavorth ACP Gateway",
  version: VERSION,
};
