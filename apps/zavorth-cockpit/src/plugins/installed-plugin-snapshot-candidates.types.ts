import type { ZavorthStateLeaseIdentity } from "../state/zavorth-state-lease.types.js";
import type { PluginSourceSnapshotDescriptor } from "./plugin-source-snapshot.types.js";

export type PluginSnapshotCandidateOperation = {
  "plugins.metadata.index.snapshotCandidates": {
    input: {
      identity: ZavorthStateLeaseIdentity;
      operation: "read" | "retain" | "release";
      candidates: PluginSourceSnapshotDescriptor[];
    };
    output: PluginSourceSnapshotDescriptor[];
  };
};
