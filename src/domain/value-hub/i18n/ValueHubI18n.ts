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
  | 'valueHub.decision_rejected'
  | 'valueHub.pix_copia_e_cola_title'
  | 'valueHub.pix_prompt'
  | 'valueHub.pix_btn_paid'
  | 'valueHub.pix_btn_cancel'
  | 'valueHub.pix_reconciled'
  | 'valueHub.pix_cancelled';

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
    'valueHub.pix_copia_e_cola_title': 'PIX Payment: {{merchant}}',
    'valueHub.pix_prompt': 'Copy and paste the code below in your banking app to complete the payment of R$ {{amount}}:',
    'valueHub.pix_btn_paid': 'Already Paid',
    'valueHub.pix_btn_cancel': 'Cancel',
    'valueHub.pix_reconciled': 'PIX payment of R$ {{amount}} successfully cleared and reconciled! E2E: {{e2eId}}',
    'valueHub.pix_cancelled': 'PIX payment of R$ {{amount}} has been cancelled.',
  },
  pt: {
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
    'valueHub.pix_copia_e_cola_title': 'Pagamento PIX: {{merchant}}',
    'valueHub.pix_prompt': 'Copie e cole o código abaixo no seu aplicativo bancário para concluir o pagamento de R$ {{amount}}:',
    'valueHub.pix_btn_paid': 'Já Paguei',
    'valueHub.pix_btn_cancel': 'Cancelar',
    'valueHub.pix_reconciled': 'Pagamento PIX de R$ {{amount}} liquidado e conciliado com sucesso! E2E: {{e2eId}}',
    'valueHub.pix_cancelled': 'Cobrança PIX de R$ {{amount}} foi cancelada.',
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

  /**
   * Resolves the message in a language.
   *
   * The catalogue is keyed by the product's canonical locale tags. A caller
   * may arrive with a regional tag — a session locale, a stored preference —
   * and a regional tag names the same language as its base. The base is
   * therefore the second rung of the ladder: the exact tag first, then the
   * language it belongs to, then English.
   */
  public static t(key: ValueHubMessageKey, vars?: TranslationVars, locale?: string): string {
    const targetLocale = locale ?? this.defaultLocale;
    const language = targetLocale.split('-')[0]?.toLowerCase() ?? '';
    const catalog =
      VALUE_HUB_CATALOG[targetLocale] ??
      VALUE_HUB_CATALOG[language] ??
      VALUE_HUB_CATALOG.en;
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
