/**
 * ValueHubI18n
 * 
 * Typed internationalization helper for Chat-First Value Hub interactions.
 * Invariant: 100% English-first code with dynamic, catalog-driven localization.
 * Zero hardcoded Portuguese in source code.
 */

export type ValueHubMessageKey =
  | 'valueHub.auto_approved'
  | 'valueHub.approval_required_title'
  | 'valueHub.approval_prompt'
  | 'valueHub.btn_approve'
  | 'valueHub.btn_reject'
  | 'valueHub.taint_blocked'
  | 'valueHub.replan_card_switch'
  | 'valueHub.replan_crypto_switch'
  | 'valueHub.replan_cancelled_high_fee'
  | 'valueHub.limit_increased'
  | 'valueHub.decision_approved'
  | 'valueHub.decision_rejected';

export type TranslationVars = Record<string, string | number>;

export const VALUE_HUB_CATALOG: Readonly<Record<string, Record<ValueHubMessageKey, string>>> = {
  en: {
    'valueHub.auto_approved': 'Payment of {{amount}} {{currency}} was auto-approved under bucket "{{bucketId}}". Receipt: #{{receiptId}}',
    'valueHub.approval_required_title': 'Approval Required: {{description}}',
    'valueHub.approval_prompt': 'A transaction of {{amount}} {{currency}} at {{merchant}} requires your confirmation.',
    'valueHub.btn_approve': 'Approve',
    'valueHub.btn_reject': 'Reject',
    'valueHub.taint_blocked': 'Transaction blocked: Session context is TAINTED by Sentinel security policy.',
    'valueHub.replan_card_switch': 'Payment route adjusted: switched to alternate card rail ({{rail}}).',
    'valueHub.replan_crypto_switch': 'Payment route adjusted: switched to cryptocurrency settlement rail (USDT).',
    'valueHub.replan_cancelled_high_fee': 'Transaction cancelled as requested: estimated fee ({{fee}} {{feeCurrency}}) exceeded threshold of {{maxFee}} {{feeCurrency}}.',
    'valueHub.limit_increased': 'Spending limit for bucket "{{bucketId}}" updated to {{newLimit}} {{currency}}.',
    'valueHub.decision_approved': 'Transaction of {{amount}} {{currency}} approved and dispatched.',
    'valueHub.decision_rejected': 'Transaction of {{amount}} {{currency}} rejected by operator.',
  },
  'pt-BR': {
    'valueHub.auto_approved': 'Pagamento de {{amount}} {{currency}} foi auto-aprovado no bucket "{{bucketId}}". Recibo: #{{receiptId}}',
    'valueHub.approval_required_title': 'Aprovação Necessária: {{description}}',
    'valueHub.approval_prompt': 'Uma transação de {{amount}} {{currency}} em {{merchant}} requer sua confirmação.',
    'valueHub.btn_approve': 'Aprovar',
    'valueHub.btn_reject': 'Recusar',
    'valueHub.taint_blocked': 'Transação bloqueada: Contexto de sessão marcado como TAINTED pela política do Sentinel.',
    'valueHub.replan_card_switch': 'Rota de pagamento ajustada: alternado para cartão alternativo ({{rail}}).',
    'valueHub.replan_crypto_switch': 'Rota de pagamento ajustada: alternado para liquidação em criptoativo (USDT).',
    'valueHub.replan_cancelled_high_fee': 'Transação cancelada conforme solicitado: taxa estimada ({{fee}} {{feeCurrency}}) superou o teto de {{maxFee}} {{feeCurrency}}.',
    'valueHub.limit_increased': 'Limite de gastos do bucket "{{bucketId}}" atualizado para {{newLimit}} {{currency}}.',
    'valueHub.decision_approved': 'Transação de {{amount}} {{currency}} aprovada e enviada.',
    'valueHub.decision_rejected': 'Transação de {{amount}} {{currency}} recusada pelo operador.',
  },
};

export class ValueHubI18n {
  private static defaultLocale = 'en';

  public static setDefaultLocale(locale: string): void {
    this.defaultLocale = locale;
  }

  public static getDefaultLocale(): string {
    return this.defaultLocale;
  }

  public static t(key: ValueHubMessageKey, vars?: TranslationVars, locale?: string): string {
    const targetLocale = locale ?? this.defaultLocale;
    const catalog = VALUE_HUB_CATALOG[targetLocale] ?? VALUE_HUB_CATALOG.en;
    const template = catalog[key] ?? VALUE_HUB_CATALOG.en[key] ?? key;

    if (!vars) {
      return template;
    }

    return template.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_match, token) => {
      const val = vars[token];
      return val !== undefined ? String(val) : `{{${token}}}`;
    });
  }
}
