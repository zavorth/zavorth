import {
  SYSTEM_LIFECYCLE_EVENT_KEYS,
  getSystemLifecycleBus,
  type SystemLifecycleBus,
} from '../../../domain/governance/infrastructure/lifecycle/SystemLifecycleBus.js';

export type PluginEventDispatch = (event: string, payload: unknown) => void;

export function attachSystemLifecycleToPluginEvents(
  dispatch: PluginEventDispatch,
  lifecycleBus: SystemLifecycleBus = getSystemLifecycleBus(),
): () => void {
  const disposers = SYSTEM_LIFECYCLE_EVENT_KEYS.map((event) =>
    lifecycleBus.on(event, (payload) => dispatch(event, payload)),
  );

  return () => {
    for (const dispose of disposers) {
      dispose();
    }
  };
}
