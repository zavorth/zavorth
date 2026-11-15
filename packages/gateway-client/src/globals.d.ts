// Global Window declarations for Zavorth Desktop
// This extends the Window interface with the zavorthDesktop API exposed by the preload script.

declare global {
  interface Window {
    zavorthDesktop: {
      readonly platform: string;
      readonly version: string;
      readonly sendIpc: (channel: string, payload: unknown) => Promise<unknown>;
      readonly onIpc: (channel: string, callback: (payload: unknown) => void) => () => void;
      // Extended APIs for platform bridge (may be available depending on preload config)
      fs?: {
        readFile(path: string): Promise<number[]>;
        writeFile(path: string, data: number[]): Promise<void>;
      };
      notifications?: {
        show(options: { title: string; body: string; icon?: string; silent?: boolean }): Promise<void>;
      };
      shell?: {
        openExternal(url: string): Promise<void>;
      };
      dialog?: {
        showSaveDialog(options: { title?: string; defaultPath?: string; suggestedName?: string; filters?: readonly { name: string; extensions: readonly string[] }[] }): Promise<{ canceled: boolean; filePath?: string }>;
        showOpenDialog(options: { title?: string; defaultPath?: string; filters?: readonly { name: string; extensions: readonly string[] }[]; properties?: readonly ('openFile' | 'openDirectory' | 'multiSelections' | 'showHiddenFiles')[] }): Promise<{ canceled: boolean; filePaths: string[] }>;
      };
    };
  }
}

export {};