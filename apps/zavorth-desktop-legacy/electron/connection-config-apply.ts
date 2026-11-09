export interface AtomicConfigTransactionOptions<TConfig, TRegistry> {
  apply: () => Promise<void>
  nextConfig: TConfig
  nextRegistry: TRegistry
  preflight?: () => Promise<unknown>
  previousConfig: TConfig
  previousRegistry: TRegistry
  writeConfig: (config: TConfig) => void
  writeRegistry: (registry: TRegistry) => void
}

export type ApplyConnectionConfigAtomicallyOptions<TConfig, TRegistry> =
  AtomicConfigTransactionOptions<TConfig, TRegistry>

export class AtomicConfigurationCoordinator {
  public static async coordinate<TConfig, TRegistry>(
    options: AtomicConfigTransactionOptions<TConfig, TRegistry>
  ): Promise<void> {
    const {
      apply,
      nextConfig,
      nextRegistry,
      preflight,
      previousConfig,
      previousRegistry,
      writeConfig,
      writeRegistry
    } = options

    if (typeof preflight === 'function') {
      await preflight()
    }

    try {
      writeConfig(nextConfig)
      writeRegistry(nextRegistry)
      await apply()
    } catch (transactionError) {
      try {
        writeConfig(previousConfig)
        writeRegistry(previousRegistry)
      } catch {
        // Rollback attempt swallowed to ensure primary transaction error is preserved
      }
      throw transactionError
    }
  }
}

export async function applyConnectionConfigAtomically<TConfig, TRegistry>(
  options: AtomicConfigTransactionOptions<TConfig, TRegistry>
): Promise<void> {
  return AtomicConfigurationCoordinator.coordinate(options)
}
