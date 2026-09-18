import { execFileSync } from 'node:child_process';
declare function encodePowerShellCommand(script: any): string;
declare function powershellCandidates(): string[];
declare function decodeClipboardImageBase64(stdout: any): any;
declare function readWslWindowsClipboardImage({ exec, candidates }?: {
    exec?: typeof execFileSync;
    candidates?: string[];
}): any;
export { decodeClipboardImageBase64, encodePowerShellCommand, powershellCandidates, readWslWindowsClipboardImage };
