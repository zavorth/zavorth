import { execFileSync } from 'node:child_process';
declare function parseRegQueryValue(stdout: any, name: any): string;
declare function expandWindowsEnvRefs(value: any, env?: NodeJS.ProcessEnv): any;
declare function readWindowsUserEnvVar(name: any, { platform, env, exec }?: {
    platform?: NodeJS.Platform;
    env?: NodeJS.ProcessEnv;
    exec?: typeof execFileSync | ((file?: string, args?: any) => string);
}): any;
export { expandWindowsEnvRefs, parseRegQueryValue, readWindowsUserEnvVar };
