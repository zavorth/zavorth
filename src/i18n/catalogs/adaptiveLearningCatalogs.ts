/**
 * Adaptive Learning OS operator-facing catalogs (locale data module).
 *
 * Rendering logic lives in ZavorthAdaptiveLearningI18nService; the copy for
 * each supported locale lives HERE as data — never inline in service code.
 * Unknown locales fall back to the English catalog.
 */
export type AdaptiveLearningCatalog = {
  readonly title: string;
  readonly status: string;
  readonly green: string;
  readonly yellow: string;
  readonly red: string;
  readonly userModel: string;
  readonly shadowSkills: string;
  readonly policy: string;
  readonly greenPolicy: string;
  readonly yellowPolicy: string;
  readonly redPolicy: string;
  readonly qa: string;
  readonly autoApplied: string;
  readonly digestItems: string;
  readonly approvalItems: string;
  readonly evidenceRecords: string;
  readonly drafts: string;
};

export const ADAPTIVE_LEARNING_EN: AdaptiveLearningCatalog = {
  title: 'Zavorth Adaptive Learning OS',
  status: 'status',
  green: 'Green Lane',
  yellow: 'Yellow Lane',
  red: 'Red Lane',
  userModel: 'userModel',
  shadowSkills: 'shadowSkills',
  policy: 'Policy: local-only, reversible and inspectable learning.',
  greenPolicy: 'Green Lane can adapt low-risk preferences with receipts.',
  yellowPolicy: 'Yellow Lane stages procedures, drafts and skill improvements for digest review.',
  redPolicy: 'Red Lane requires explicit approval and blocks raw psychological diagnosis.',
  qa: 'QA',
  autoApplied: 'auto-applied',
  digestItems: 'digest item(s)',
  approvalItems: 'approval item(s)',
  evidenceRecords: 'evidence-bound record(s)',
  drafts: 'draft(s)',
};

export const ADAPTIVE_LEARNING_PT_BR: AdaptiveLearningCatalog = {
  title: 'Sistema de Aprendizado Adaptativo Zavorth',
  status: 'status',
  green: 'Faixa Verde',
  yellow: 'Faixa Amarela',
  red: 'Faixa Vermelha',
  userModel: 'modeloUser',
  shadowSkills: 'skillsSombra',
  policy: 'Politica: aprendizado local, reversivel e inspecionavel.',
  greenPolicy: 'A Faixa Verde adapta preferencias de baixo risco com recibos.',
  yellowPolicy: 'A Faixa Amarela prepara procedimentos, rascunhos e melhorias de skill para review.',
  redPolicy: 'A Faixa Vermelha exige aprovacao explicita e bloqueia diagnostico psicologico bruto.',
  qa: 'QA',
  autoApplied: 'autoaplicado(s)',
  digestItems: 'item(s) no digest',
  approvalItems: 'item(s) exigindo aprovacao',
  evidenceRecords: 'registro(s) com evidence',
  drafts: 'rascunho(s)',
};
