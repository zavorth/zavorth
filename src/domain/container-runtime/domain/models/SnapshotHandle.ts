/**
 * SnapshotHandle — opaque reference to a container checkpoint/snapshot.
 */
export interface SnapshotHandle {
  readonly id: string;
  readonly containerId: string;
  readonly createdAt: Date;
}
