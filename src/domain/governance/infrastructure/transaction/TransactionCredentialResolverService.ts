import type { UserCredentialVaultService } from '../../../domain/security/vault/UserCredentialVaultService.js';
import { getGlobalUserCredentialVault } from '../../../domain/security/vault/UserCredentialVaultService.js';

export const TRANSACTION_CREDENTIAL_MISSING_MESSAGE =
  'Credential not found. Configure your provider keys in .env or send them through the vault.';

export interface PixBaaSCredentialStatus {
  readonly available: boolean;
  readonly provider?: 'inter' | 'celcoin' | 'vault_baas';
  readonly clientId?: string;
  readonly sourceKey?: string;
  readonly missingMessage?: string;
}

export interface CardIssuanceCredentialStatus {
  readonly available: boolean;
  readonly provider?: 'stripe' | 'lithic' | 'baas_card' | 'vault_card';
  readonly apiKey?: string;
  readonly missingMessage?: string;
}

export interface Web3CredentialStatus {
  readonly available: boolean;
  readonly provider?: 'env_private_key' | 'vault_derived' | 'rpc_provider';
  readonly rpcUrl?: string;
  readonly missingMessage?: string;
}

export class TransactionCredentialResolverService {
  /**
   * Resolves credentials for autonomous BaaS Pix (Mode A).
   * Supports Banco Inter and Celcoin via .env, or via encrypted credentials in UserCredentialVaultService.
   */
  public static resolvePixBaaSCredentials(
    vaultService?: UserCredentialVaultService,
  ): PixBaaSCredentialStatus {
    // 1. Check Banco Inter environment variables
    const interClientId = process.env.INTER_CLIENT_ID?.trim();
    const interClientSecret = process.env.INTER_CLIENT_SECRET?.trim();
    if (interClientId && interClientSecret) {
      return {
        available: true,
        provider: 'inter',
        clientId: interClientId,
        sourceKey: process.env.INTER_CERT_PATH?.trim(),
      };
    }

    // 2. Check Celcoin environment variables
    const celcoinClientId = process.env.CELCOIN_CLIENT_ID?.trim();
    const celcoinClientSecret = process.env.CELCOIN_CLIENT_SECRET?.trim();
    if (celcoinClientId && celcoinClientSecret) {
      return {
        available: true,
        provider: 'celcoin',
        clientId: celcoinClientId,
        sourceKey: process.env.PIX_DEFAULT_SOURCE_KEY?.trim(),
      };
    }

    // 3. Check Vault for stored banking credentials
    const vault = vaultService ?? getGlobalUserCredentialVault();
    if (vault.isUnlocked()) {
      try {
        const credentials = vault.list({ kind: 'api_key' });
        const bankingCred = credentials.find(
          (c) =>
            c.domain.toLowerCase().includes('inter') ||
            c.domain.toLowerCase().includes('celcoin') ||
            c.domain.toLowerCase().includes('pix') ||
            c.domain.toLowerCase().includes('bank'),
        );
        if (bankingCred) {
          return {
            available: true,
            provider: 'vault_baas',
            clientId: bankingCred.id,
          };
        }
      } catch {
        // Vault check fallback
      }
    }

    return {
      available: false,
      missingMessage: TRANSACTION_CREDENTIAL_MISSING_MESSAGE,
    };
  }

  /**
   * Resolves credentials for disposable virtual card issuance.
   */
  public static resolveCardIssuanceCredentials(
    vaultService?: UserCredentialVaultService,
  ): CardIssuanceCredentialStatus {
    const stripeKey = process.env.STRIPE_SECRET_KEY?.trim();
    if (stripeKey) {
      return { available: true, provider: 'stripe', apiKey: stripeKey };
    }

    const lithicKey = process.env.LITHIC_API_KEY?.trim();
    if (lithicKey) {
      return { available: true, provider: 'lithic', apiKey: lithicKey };
    }

    const baasCardKey = (process.env.BAAS_CARD_API_KEY || process.env.CARD_ISSUANCE_API_KEY)?.trim();
    if (baasCardKey) {
      return { available: true, provider: 'baas_card', apiKey: baasCardKey };
    }

    const vault = vaultService ?? getGlobalUserCredentialVault();
    if (vault.isUnlocked()) {
      try {
        const credentials = vault.list();
        const cardCred = credentials.find(
          (c) =>
            c.kind === 'card' ||
            c.domain.toLowerCase().includes('stripe') ||
            c.domain.toLowerCase().includes('lithic') ||
            c.domain.toLowerCase().includes('card'),
        );
        if (cardCred) {
          return { available: true, provider: 'vault_card', apiKey: cardCred.id };
        }
      } catch {
        // Vault check fallback
      }
    }

    return {
      available: false,
      missingMessage: TRANSACTION_CREDENTIAL_MISSING_MESSAGE,
    };
  }

  /**
   * Resolves Web3 RPC and wallet credentials.
   */
  public static resolveWeb3Credentials(
    network: string,
    vaultService?: UserCredentialVaultService,
  ): Web3CredentialStatus {
    const netUpper = network.toUpperCase();
    const envRpc =
      process.env[`${netUpper}_RPC_URL`]?.trim() ||
      process.env.WEB3_RPC_URL?.trim();

    const envPrivKey = process.env.WEB3_PRIVATE_KEY?.trim();
    if (envPrivKey) {
      return {
        available: true,
        provider: 'env_private_key',
        rpcUrl: envRpc,
      };
    }

    const vault = vaultService ?? getGlobalUserCredentialVault();
    if (vault.isUnlocked()) {
      return {
        available: true,
        provider: 'vault_derived',
        rpcUrl: envRpc,
      };
    }

    return {
      available: true, // Sovereign non-custodial local key derivation available by default
      provider: 'vault_derived',
      rpcUrl: envRpc,
    };
  }

  /**
   * Determines if a typed connector kind has live execution credentials.
   */
  public static hasCredentialForConnector(
    kind: string,
    vaultService?: UserCredentialVaultService,
  ): boolean {
    if (kind === 'payment') {
      const pixStatus = this.resolvePixBaaSCredentials(vaultService);
      const cardStatus = this.resolveCardIssuanceCredentials(vaultService);
      return pixStatus.available || cardStatus.available;
    }

    if (kind === 'commerce') {
      const cardStatus = this.resolveCardIssuanceCredentials(vaultService);
      return cardStatus.available;
    }

    if (kind === 'wallet' || kind === 'exchange') {
      const web3Status = this.resolveWeb3Credentials('base', vaultService);
      return web3Status.available;
    }

    return false;
  }
}
