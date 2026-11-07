/**
 * Binary Swap Adapter Factory
 *
 * Selects and instantiates the correct atomic binary swap strategy
 * based on the host operating system (Win32 vs POSIX).
 */

import type { IBinarySwapPort } from '../domain/ports/IBinarySwapPort.js';
import { Win32AtomicBinarySwapAdapter, type BinarySwapAdapterDependencies } from './Win32AtomicBinarySwapAdapter.js';
import { PosixAtomicBinarySwapAdapter, type PosixBinarySwapDependencies } from './PosixAtomicBinarySwapAdapter.js';

export class BinarySwapAdapterFactory {
  public static create(
    platform: NodeJS.Platform = process.platform,
    dependencies: BinarySwapAdapterDependencies & PosixBinarySwapDependencies = {},
  ): IBinarySwapPort {
    if (platform === 'win32') {
      return new Win32AtomicBinarySwapAdapter(dependencies);
    }

    return new PosixAtomicBinarySwapAdapter(dependencies);
  }
}
