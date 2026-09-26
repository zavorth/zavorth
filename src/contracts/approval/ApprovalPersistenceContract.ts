export interface ApprovalSnapshotStore<TMap extends Record<string, unknown>> {
  loadSnapshot<K extends keyof TMap & string>(key: K): TMap[K] | null;
  saveSnapshot<K extends keyof TMap & string>(key: K, value: TMap[K]): void;
}
