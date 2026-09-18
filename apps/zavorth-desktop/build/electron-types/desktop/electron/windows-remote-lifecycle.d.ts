declare function psLiteral(value: any): string;
declare function encodedPowerShell(script: any): string;
declare function powerShellCommand(script: any): string;
declare function probeWindowsRemote(ssh: any, explicitHermesPath?: string): Promise<any>;
/**
 * Fail-closed install marker gate for a fresh/relaunched Desktop process.
 * This uses only PowerShell/.NET and therefore never imports the remote
 * checkout while an updater may be replacing it.
 */
declare function assertWindowsRemoteInstallUpdateClear(ssh: any, hermesHome: any): Promise<void>;
declare function detectRemotePlatform(ssh: any, explicitHermesPath?: string): Promise<any>;
declare function helperCommand(runtime: any, operation: any, args?: any[]): string;
declare function helper(ssh: any, runtime: any, operation: any, args?: any[], stdinData?: any): Promise<any>;
declare function atomicWindowsSpawnCommand(runtime: any, reservation?: any): string;
declare function validLock(lock: any, ownershipId: any): boolean;
declare function reusableWindowsLock(lock: any, state: any, profile: any, reuseToken: any, runtime: any): boolean;
/**
 * Terminate a Windows serve only after the persisted ownership record and the
 * kernel creation-time proof still match the exact scope Desktop connected.
 * Leave the record in place for the post-update reconnect to reclaim; this
 * prevents a delayed cleanup from deleting a replacement owner's record.
 */
declare function terminateOwnedWindowsDashboardForUpdate(ssh: any, runtime: any, expected: any): Promise<{
    pid: any;
    terminated: boolean;
    alreadyStopped: boolean;
}>;
declare function connectWindowsRemote(deps: any): Promise<{
    baseUrl: string;
    token: any;
    remotePort: any;
    localPort: any;
    pid: any;
    reused: boolean;
    platform: {
        os: string;
        arch: any;
    };
    hermesPath: any;
    hermesVersion: any;
    ownershipId: any;
    spawnNonce: any;
    creationTimeNs: any;
    hermesHome: any;
    pythonPath: any;
}>;
declare function buildWindowsInteractiveCommand(remoteCwd?: string): string;
export { assertWindowsRemoteInstallUpdateClear, atomicWindowsSpawnCommand, buildWindowsInteractiveCommand, connectWindowsRemote, detectRemotePlatform, encodedPowerShell, helper, helperCommand, powerShellCommand, probeWindowsRemote, psLiteral, reusableWindowsLock, terminateOwnedWindowsDashboardForUpdate, validLock };
