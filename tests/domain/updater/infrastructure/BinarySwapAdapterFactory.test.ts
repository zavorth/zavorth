import { BinarySwapAdapterFactory } from '../../../../src/domain/updater/infrastructure/BinarySwapAdapterFactory';
import { Win32AtomicBinarySwapAdapter } from '../../../../src/domain/updater/infrastructure/Win32AtomicBinarySwapAdapter';
import { PosixAtomicBinarySwapAdapter } from '../../../../src/domain/updater/infrastructure/PosixAtomicBinarySwapAdapter';

describe('BinarySwapAdapterFactory', () => {
  it('instantiates Win32AtomicBinarySwapAdapter when platform is win32', () => {
    const adapter = BinarySwapAdapterFactory.create('win32');
    expect(adapter).toBeInstanceOf(Win32AtomicBinarySwapAdapter);
  });

  it('instantiates PosixAtomicBinarySwapAdapter when platform is darwin (macOS)', () => {
    const adapter = BinarySwapAdapterFactory.create('darwin');
    expect(adapter).toBeInstanceOf(PosixAtomicBinarySwapAdapter);
  });

  it('instantiates PosixAtomicBinarySwapAdapter when platform is linux', () => {
    const adapter = BinarySwapAdapterFactory.create('linux');
    expect(adapter).toBeInstanceOf(PosixAtomicBinarySwapAdapter);
  });
});
