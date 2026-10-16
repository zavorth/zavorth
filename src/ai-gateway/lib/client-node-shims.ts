/**
 * client-node-shims — browser-safe no-op shims for the `node:fs`,
 * `node:path` and `node:crypto` scheme imports that legacy server modules
 * pull into the client bundle (logger -> logEnv -> zavorthYaml chain).
 *
 * Applied ONLY on the client build via next.config.mjs webpack
 * `resolve.alias` (the server keeps real Node builtins). Every exported
 * function degrades gracefully: fs probes return false / empty content so
 * the guarded config loaders fall back to env/default values, exactly as
 * they do when the files are absent.
 */

type Noop = () => undefined;

const noop: Noop = () => undefined;

export const existsSync = (): boolean => false;
export const readFileSync = (): string => '';
export const writeFileSync = noop;
export const appendFileSync = noop;
export const mkdirSync = noop;
export const renameSync = noop;
export const unlinkSync = noop;
export const statSync = (): never => {
  throw new Error('client-node-shims: statSync is unavailable in the browser');
};
export const readdirSync = (): string[] => [];

export const join = (...parts: string[]): string => parts.filter(Boolean).join('/');
export const dirname = (value: string): string => {
  const index = value.lastIndexOf('/');
  return index > 0 ? value.slice(0, index) : '.';
};
export const basename = (value: string): string => value.split('/').pop() ?? value;
export const extname = (value: string): string => {
  const base = basename(value);
  const dot = base.lastIndexOf('.');
  return dot > 0 ? base.slice(dot) : '';
};
export const resolve = (...parts: string[]): string => join(...parts);
export const sep = '/';

export const randomUUID = (): string => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (char) => {
    const random = Math.trunc(Math.random() * 16);
    const value = char === 'x' ? random : (random & 0x3) | 0x8;
    return value.toString(16);
  });
};

export const createHash = (): { update: (value: string) => unknown; digest: () => string } => {
  let acc = 0;
  return {
    update(value: string) {
      for (let i = 0; i < value.length; i += 1) {
        acc = (acc * 31 + value.charCodeAt(i)) >>> 0;
      }
      return this;
    },
    digest: () => acc.toString(16),
  };
};

/**
 * Default export covers the `import fs from "node:fs"` default-import style
 * used across the legacy client modules.
 */
export default {
  existsSync,
  readFileSync,
  writeFileSync,
  appendFileSync,
  mkdirSync,
  renameSync,
  unlinkSync,
  statSync,
  readdirSync,
  join,
  dirname,
  basename,
  extname,
  resolve,
  sep,
  randomUUID,
  createHash,
};
