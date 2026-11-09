/// <reference types="vite/client" />

interface Window {
  zavorthDesktop?: {
    platform: string;
    version: string;
    sendIpc: (channel: string, payload: unknown) => Promise<unknown>;
    onIpc: (channel: string, callback: (payload: unknown) => void) => () => void;
  };
}
