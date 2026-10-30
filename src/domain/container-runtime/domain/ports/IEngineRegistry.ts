import type { IContainerEngine } from './IContainerEngine.js';
import type { ContainerHandle } from '../models/index.js';

/**
 * IEngineRegistry — pluggable engine catalogue. Engines self-register at
 * bootstrap; consumers ask the registry, never a concrete class.
 */
export interface IEngineRegistry {
  register(engine: IContainerEngine): void;
  get(name: string): IContainerEngine | null;
  getAll(): readonly IContainerEngine[];
  resolve(nameOrCapability: string): IContainerEngine | null;
  listAvailable(): Promise<readonly IContainerEngine[]>;
}
