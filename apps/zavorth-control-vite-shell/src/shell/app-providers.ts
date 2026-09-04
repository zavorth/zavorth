/**
 * Zavorth control shell — context holder.
 *
 * Minimal provider/subscriber without any UI framework dependency.
 * app.ts installs the real context once; inbox and panels subscribe.
 */

import { createEmptyZavorthAppContext, type ZavorthAppContext } from './app-context.js';

type Listener = (context: ZavorthAppContext) => void;

let current: ZavorthAppContext = createEmptyZavorthAppContext();
const listeners = new Set<Listener>();

export function installZavorthAppContext(context: ZavorthAppContext): void {
  current = context;
  for (const listener of Array.from(listeners)) {
    try {
      listener(current);
    } catch {
      continue;
    }
  }
}

export function readZavorthAppContext(): ZavorthAppContext {
  return current;
}

export function subscribeZavorthAppContext(listener: Listener): () => void {
  listeners.add(listener);
  return (): void => {
    listeners.delete(listener);
  };
}

export function resetZavorthAppContext(): void {
  current = createEmptyZavorthAppContext();
  listeners.clear();
}
