import { resolve } from "node:path";

export const ZAVORTH_PACKAGE_LIFECYCLE_LEASE_SCOPE = "zavorth-package-lifecycle";

export type ZavorthPackageLifecycleArtifact =
  | { kind: "plugin"; source: "zavorthhub"; ref: string }
  | { kind: "skill"; source: "zavorthhub"; ref: string; workspace: string };

export function zavorthPackageLifecycleLeaseKey(artifact: ZavorthPackageLifecycleArtifact): string {
  return artifact.kind === "skill"
    ? `skill:${artifact.source}:workspace:${resolve(artifact.workspace)}`
    : `${artifact.kind}:${artifact.source}:${artifact.ref}`;
}
