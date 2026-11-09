export interface DesktopBridge {
  readonly isElectron: boolean;
  readonly platform: string;
  readonly sendIpc: <TResult = unknown, TPayload = unknown>(
    channel: string,
    payload?: TPayload
  ) => Promise<TResult>;
  readonly onIpc: <TPayload = unknown>(
    channel: string,
    callback: (payload: TPayload) => void
  ) => () => void;
}

class SovereignDesktopBridge implements DesktopBridge {
  readonly isElectron: boolean;
  readonly platform: string;

  constructor() {
    this.isElectron = typeof window !== 'undefined' && Boolean(window.zavorthDesktop);
    this.platform = window.zavorthDesktop?.platform ?? 'web';
  }

  async sendIpc<TResult = unknown, TPayload = unknown>(
    channel: string,
    payload?: TPayload
  ): Promise<TResult> {
    if (this.isElectron && window.zavorthDesktop) {
      return (await window.zavorthDesktop.sendIpc(channel, payload)) as TResult;
    }
    // Graceful web fallback for standalone browser preview mode
    return null as unknown as TResult;
  }

  onIpc<TPayload = unknown>(
    channel: string,
    callback: (payload: TPayload) => void
  ): () => void {
    if (this.isElectron && window.zavorthDesktop) {
      return window.zavorthDesktop.onIpc(channel, (data) => callback(data as TPayload));
    }
    return () => {};
  }
}

export const desktopBridge: DesktopBridge = new SovereignDesktopBridge();
