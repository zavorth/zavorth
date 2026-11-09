export interface SovereignAgentPageLifetime {
  retired: () => Promise<void>;
  retire: () => void;
}

export class SovereignAgentLifetimeController implements SovereignAgentPageLifetime {
  private activeResolver = Promise.withResolvers<void>();

  public readonly retired = (): Promise<void> => {
    return this.activeResolver.promise;
  };

  public readonly retire = (): void => {
    this.activeResolver.resolve();
    this.activeResolver = Promise.withResolvers<void>();
  };
}

export function createAgentsPageLifetime(): SovereignAgentPageLifetime {
  return new SovereignAgentLifetimeController();
}
