/**
 * Connector Bridge
 * 
 * Adapta ZavorthPaymentConnector (nativo) → ZavorthValueRailAdapter (registry)
 * Permite que conectores nativos do transaction plane sejam usados pelo plugin system.
 */

import type {
  ZavorthValueRailAdapter,
  ValueTransactionIntent,
  ValueRailRehearseResult,
  ZavorthValueRailActionInput,
  ZavorthValueRailActionResult,
  ValueRailBalanceProbeResult,
  ZavorthValueRailType,
  ZavorthTransactionActionKind,
} from '@zavorth/contracts/transaction/ZavorthTransactionPlaneContract.js';
import type { ZavorthPaymentConnector } from '@zavorth/contracts/transaction/ZavorthPaymentConnectorContract.js';
import { createHash } from 'node:crypto';

/**
 * Mapeia ZavorthTransactionActionKind → Payment connector operations
 */
const ACTION_KIND_MAP: Record<ZavorthTransactionActionKind, 'payment' | 'refund' | 'reversal'> = {
  'payment-submit': 'payment',
  'refund-request': 'refund',
  'purchase-submit': 'payment',
  'subscription-create': 'payment',
  'mandate-create': 'payment',
  'currency-conversion': 'payment',
  'trade-order': 'payment',
  'asset-transfer': 'payment',
  'asset-withdrawal': 'payment',
  'api-credit-purchase': 'payment',
  'trade-cancel': 'reversal',
  'subscription-cancel': 'reversal',
  'mandate-revoke': 'reversal',
  'market-data-read': 'payment',
  'price-monitor': 'payment',
  'cart-preview': 'payment',
};

const PAYMENT_ACTION_KINDS: ZavorthTransactionActionKind[] = [
  'payment-submit',
  'purchase-submit',
  'subscription-create',
  'mandate-create',
  'currency-conversion',
  'trade-order',
  'asset-transfer',
  'asset-withdrawal',
  'api-credit-purchase',
];

const REFUND_ACTION_KINDS: ZavorthTransactionActionKind[] = [
  'refund-request',
];

const REVERSAL_ACTION_KINDS: ZavorthTransactionActionKind[] = [
  'trade-cancel',
  'subscription-cancel',
  'mandate-revoke',
];

/**
 * Cria um ValueRailAdapter a partir de um ZavorthPaymentConnector nativo
 */
export function createValueRailAdapterFromPaymentConnector(
  connector: ZavorthPaymentConnector,
  options: {
    railType: ZavorthValueRailType;
    supportedActions?: ZavorthTransactionActionKind[];
    declaredFeeHint?: number;
  }
): ZavorthValueRailAdapter {
  const { railType, supportedActions = PAYMENT_ACTION_KINDS, declaredFeeHint = 0 } = options;

  return {
    id: `${connector.id}.rail`,
    name: `${connector.name} Rail`,
    railType,
    supportedActions,
    declaredFeeHint,

    async rehearse(intent: ValueTransactionIntent): Promise<ValueRailRehearseResult> {
      try {
        // Converter intent para PaymentIntentInput
        const paymentIntentInput = {
          intentId: `intent_${createHash('sha256').update(`${intent.actionKind}:${intent.amount}:${intent.currency}:${intent.recipient}:${Date.now()}`).digest('hex').slice(0, 16)}`,
          amount: intent.amount,
          currency: intent.currency,
          merchant: intent.recipient,
          description: intent.description ?? `${intent.actionKind} via ${connector.id}`,
          customerReference: intent.bucketId,
          metadata: {
            ...intent.metadata,
            actionKind: intent.actionKind,
            grantToken: intent.grantToken,
            leaseId: intent.leaseId,
            channelOrigin: intent.channelOrigin,
          },
        };

        // Usar initIntent + preview do conector nativo
        const intentResult = await connector.initIntent(paymentIntentInput);
        if (intentResult.status === 'failed') {
          return {
            viable: false,
            estimatedFee: 0,
            feeCurrency: intent.currency,
            balanceSufficient: false,
            networkHealthy: false,
            simulatedAt: new Date().toISOString(),
            error: `Failed to initialize intent: ${intentResult.status}`,
          };
        }

        const preview = await connector.preview(intentResult.intentId);

        return {
          viable: preview.allowed,
          estimatedFee: preview.fees,
          feeCurrency: intent.currency,
          balanceSufficient: true, // O conector nativo não expõe balance probe
          networkHealthy: true,
          simulatedAt: new Date().toISOString(),
          quoteId: intentResult.receiptId,
          estimatedSettlementMs: railType === 'pix' ? 5000 : 30000,
          warnings: preview.approvalRequired ? ['Approval required for live execution'] : [],
          error: preview.allowed ? undefined : preview.reason,
        };
      } catch (error) {
        return {
          viable: false,
          estimatedFee: 0,
          feeCurrency: intent.currency,
          balanceSufficient: false,
          networkHealthy: false,
          simulatedAt: new Date().toISOString(),
          error: error instanceof Error ? error.message : String(error),
        };
      }
    },

    async executeAction(input: ZavorthValueRailActionInput): Promise<ZavorthValueRailActionResult> {
      try {
        const actionType = ACTION_KIND_MAP[input.actionKind] ?? 'payment';
        
        // Criar intent
        const paymentIntentInput = {
          intentId: `intent_${createHash('sha256').update(`${input.actionKind}:${input.amount}:${input.currency}:${input.recipient}:${Date.now()}`).digest('hex').slice(0, 16)}`,
          amount: input.amount,
          currency: input.currency,
          merchant: input.recipient,
          description: input.description ?? `${input.actionKind} via ${connector.id}`,
          customerReference: input.bucketId,
          metadata: {
            ...input.metadata,
            actionKind: input.actionKind,
            grantToken: input.grantToken,
            leaseId: input.leaseId,
            mcc: input.mcc,
            domainOrAddress: input.domainOrAddress,
          },
        };

        const intentResult = await connector.initIntent(paymentIntentInput);
        if (intentResult.status === 'failed') {
          return {
            success: false,
            transactionId: '',
            actionKind: input.actionKind,
            amount: input.amount,
            currency: input.currency,
            railType,
            receiptHash: '',
            executedAt: new Date().toISOString(),
            error: 'Failed to initialize payment intent',
          };
        }

        // Executar via conector nativo
        const executionInput = {
          intentId: intentResult.intentId,
          approvalToken: input.approvalToken,
          confirmedByOwner: !!input.approvalToken,
          allowLive: true,
        };

        const executionResult = await connector.execute(executionInput);

        if (executionResult.status === 'rejected' || executionResult.status === 'failed') {
          return {
            success: false,
            transactionId: executionResult.executionId,
            actionKind: input.actionKind,
            amount: input.amount,
            currency: input.currency,
            railType,
            receiptHash: executionResult.receipt,
            executedAt: executionResult.executedAt,
            error: executionResult.error ?? `Execution ${executionResult.status}`,
          };
        }

        // Reconciliação automática para confirmar
        const reconciliation = await connector.reconcile(executionResult.executionId);

        return {
          success: true,
          transactionId: executionResult.executionId,
          actionKind: input.actionKind,
          amount: executionResult.amount,
          currency: executionResult.currency,
          railType,
          receiptHash: executionResult.receipt,
          executedAt: executionResult.executedAt,
          declaredFeeHint,
          realFee: 0, // O conector nativo não expõe fee real separado
          feeCurrency: input.currency,
          rehearsalQuoteId: intentResult.receiptId,
        };
      } catch (error) {
        return {
          success: false,
          transactionId: `failed_${Date.now()}`,
          actionKind: input.actionKind,
          amount: input.amount,
          currency: input.currency,
          railType,
          receiptHash: '',
          executedAt: new Date().toISOString(),
          error: error instanceof Error ? error.message : String(error),
        };
      }
    },

    async probeBalance(): Promise<ValueRailBalanceProbeResult> {
      // Conectores de pagamento não têm balance probe tradicional
      return {
        balance: 0,
        currency: 'BRL',
        isStale: true,
        probedAt: new Date().toISOString(),
        details: {
          note: 'Payment connectors do not expose balance probe',
          connectorId: connector.id,
        },
      };
    },
  };
}

/**
 * Registra um conector nativo no registry como ValueRailAdapter
 */
export function registerNativeConnectorAsRail(
  registry: { registerValueRailAdapter: (adapter: ZavorthValueRailAdapter) => void },
  connector: ZavorthPaymentConnector,
  railType: ZavorthValueRailType,
  extraActions: ZavorthTransactionActionKind[] = []
): void {
  const supportedActions = [...new Set([...PAYMENT_ACTION_KINDS, ...extraActions])];
  const adapter = createValueRailAdapterFromPaymentConnector(connector, {
    railType,
    supportedActions,
  });
  registry.registerValueRailAdapter(adapter);
}

/**
 * Tipos de rail para conectores conhecidos
 */
export const CONNECTOR_RAIL_TYPES: Record<string, ZavorthValueRailType> = {
  pix: 'pix',
  stripe: 'card',
  openbanking: 'bank',
  upi: 'pix',
  fednow: 'bank',
  'sepa-instant': 'bank',
  codi: 'bank',
  mercadopago: 'card',
  sendgrid: 'webhook',
  'aws-ses': 'webhook',
  auth0: 'webhook',
  keycloak: 'webhook',
};

/**
 * Carrega e registra todos os conectores nativos habilitados
 */
export async function loadAndRegisterNativeConnectors(
  registry: { registerValueRailAdapter: (adapter: ZavorthValueRailAdapter) => void },
  enabledConnectorIds: string[]
): Promise<void> {
  for (const id of enabledConnectorIds) {
    try {
      let connector: ZavorthPaymentConnector | null = null;
      const railType = CONNECTOR_RAIL_TYPES[id] ?? 'plugin';

      switch (id) {
        case 'pix': {
          const { PixPaymentConnector } = await import('../domain/governance/infrastructure/transaction/connectors/PixPaymentConnector.js');
          connector = new PixPaymentConnector();
          break;
        }
        case 'stripe': {
          const { StripePaymentConnector } = await import('../domain/governance/infrastructure/transaction/connectors/StripePaymentConnector.js');
          connector = new StripePaymentConnector();
          break;
        }
        case 'openbanking': {
          const { OpenBankingPaymentConnector } = await import('../domain/governance/infrastructure/transaction/connectors/OpenBankingPaymentConnector.js');
          connector = new OpenBankingPaymentConnector();
          break;
        }
        case 'mercadopago': {
          const { MercadoPagoPaymentConnector } = await import('../core/connectors/MercadoPagoPaymentConnector.js');
          connector = new MercadoPagoPaymentConnector();
          break;
        }
        case 'sendgrid': {
          const { SendGridEmailConnector } = await import('../core/connectors/SendGridEmailConnector.js');
          connector = new SendGridEmailConnector();
          break;
        }
        case 'aws-ses': {
          const { AWSESEmailConnector } = await import('../core/connectors/AWSESEmailConnector.js');
          connector = new AWSESEmailConnector();
          break;
        }
        case 'auth0': {
          const { Auth0UserConnector } = await import('../core/connectors/Auth0UserConnector.js');
          connector = new Auth0UserConnector();
          break;
        }
        case 'keycloak': {
          const { KeycloakUserConnector } = await import('../core/connectors/KeycloakUserConnector.js');
          connector = new KeycloakUserConnector();
          break;
        }
        case 'upi': {
          const { UPIPaymentConnector } = await import('../domain/governance/infrastructure/transaction/connectors/UPIPaymentConnector.js');
          connector = new UPIPaymentConnector();
          break;
        }
        case 'fednow': {
          const { FedNowPaymentConnector } = await import('../domain/governance/infrastructure/transaction/connectors/FedNowPaymentConnector.js');
          connector = new FedNowPaymentConnector();
          break;
        }
        case 'sepa-instant': {
          const { SepaInstantPaymentConnector } = await import('../domain/governance/infrastructure/transaction/connectors/SepaInstantPaymentConnector.js');
          connector = new SepaInstantPaymentConnector();
          break;
        }
        case 'codi': {
          const { CoDiPaymentConnector } = await import('../domain/governance/infrastructure/transaction/connectors/CoDiPaymentConnector.js');
          connector = new CoDiPaymentConnector();
          break;
        }
        default:
          console.warn(`[ConnectorBridge] Unknown native connector: ${id}`);
          continue;
      }

      if (connector) {
        registerNativeConnectorAsRail(registry, connector, railType);
        console.log(`[ConnectorBridge] Registered native connector: ${id} (rail: ${railType})`);
      }
    } catch (error) {
      console.error(`[ConnectorBridge] Failed to load native connector ${id}:`, error);
    }
  }
}