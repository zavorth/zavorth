export interface TerminalExitPayload {
    code: number | null;
    signal: string | null;
}
interface TerminalOutputGateOptions {
    onExitFlushed: () => void;
    sendData: (data: string) => void;
    sendExit: (payload: TerminalExitPayload) => void;
}
export declare function createTerminalOutputGate({ onExitFlushed, sendData, sendExit }: TerminalOutputGateOptions): {
    attach(): void;
    data(chunk: string): void;
    exit(payload: TerminalExitPayload): void;
};
export {};
