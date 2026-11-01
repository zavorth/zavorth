import {
  ZavorthWebActionConnector,
  getGlobalWebActionConnector,
  WEB_ACTION_TYPED_CONNECTOR_DEFINITION,
  type WebActionFormSchema,
} from '../../../../src/domain/governance/infrastructure/transaction/ZavorthWebActionConnector.js';
import { ZavorthTransactionConnectorRegistryService } from '../../../../src/domain/governance/infrastructure/transaction/ZavorthTransactionConnectorRegistryService.js';

describe('ZavorthWebActionConnector - Universal Action Plane & Administrative Forms', () => {
  let connector: ZavorthWebActionConnector;

  beforeEach(() => {
    connector = new ZavorthWebActionConnector();
  });

  const GOV_BR_SCHEMA: WebActionFormSchema = {
    id: 'govbr_certidao_negativa',
    portalName: 'Receita Federal do Brasil (Gov.br)',
    portalUrl: 'https://servicos.receita.fazenda.gov.br/certidao',
    category: 'government',
    fields: [
      { name: 'fullName', label: 'Nome Completo', type: 'text', required: true },
      { name: 'cpf', label: 'CPF', type: 'cpf', required: true, sensitive: true },
      { name: 'birthDate', label: 'Data de Nascimento', type: 'date', required: true },
      { name: 'email', label: 'E-mail de Notificação', type: 'email', required: false },
    ],
  };

  const BANKING_SLIP_SCHEMA: WebActionFormSchema = {
    id: 'boleto_pagamento_bancario',
    portalName: 'Portal DDA / Liquidação de Boletos',
    portalUrl: 'https://banking.zavorth.internal/boletos',
    category: 'banking_slip',
    fields: [
      { name: 'beneficiaryCnpj', label: 'CNPJ Beneficiário', type: 'cnpj', required: true },
      { name: 'barcodeNumber', label: 'Linha Digitável', type: 'text', required: true, sensitive: true },
      { name: 'amount', label: 'Valor do Documento', type: 'currency', required: true },
      { name: 'dueDate', label: 'Data de Vencimento', type: 'date', required: true },
    ],
  };

  it('provides a valid sovereign typed connector definition', () => {
    const def = connector.getDefinition();
    expect(def.id).toBe('zavorth.connector.web-action.typed');
    expect(def.kind).toBe('web-action');
    expect(def.trusted).toBe(true);
    expect(def.supportedModes).toContain('dry-run');
    expect(def.supportedModes).toContain('live');
    expect(def.rawSecretsAccepted).toBe(false);
  });

  it('performs dry-run inspection on Gov.br form with valid Brazilian CPF', () => {
    // Valid Brazilian CPF with checksum
    const plan = connector.inspectAndDryRun(GOV_BR_SCHEMA, {
      fullName: 'Carlos Eduardo Santos',
      cpf: '52998224725', // Valid test CPF
      birthDate: '1988-04-12',
      email: 'carlos.santos@governo.example',
    });

    expect(plan.dryRunSuccess).toBe(true);
    expect(plan.missingFields).toHaveLength(0);
    expect(plan.validationErrors).toHaveLength(0);
    expect(plan.riskLevel).toBe('high');
    expect(plan.requiresHumanApproval).toBe(true);

    const cpfField = plan.fieldsToFill.find((f) => f.fieldName === 'cpf');
    expect(cpfField?.valid).toBe(true);
    expect(cpfField?.maskedValue).toMatch(/\*{4,}/);
    expect(cpfField?.maskedValue).not.toBe('52998224725');
  });

  it('blocks dry-run when required fields are missing or formats are invalid', () => {
    const plan = connector.inspectAndDryRun(GOV_BR_SCHEMA, {
      fullName: 'Carlos Eduardo Santos',
      cpf: '00000000000', // Invalid repetitive digits
      birthDate: 'invalid-date-format',
      // email omitted (optional)
    });

    expect(plan.dryRunSuccess).toBe(false);
    expect(plan.validationErrors.length).toBeGreaterThanOrEqual(2);
    expect(plan.validationErrors.some((e) => e.includes('CPF'))).toBe(true);
    expect(plan.validationErrors.some((e) => e.includes('date format'))).toBe(true);
  });

  it('inspects banking slip form and flags high risk and mandatory human approval', () => {
    const plan = connector.inspectAndDryRun(BANKING_SLIP_SCHEMA, {
      beneficiaryCnpj: '00000000000191', // Banco do Brasil CNPJ
      barcodeNumber: '00190000090123456789012345678901234567890123456',
      amount: '1450.75',
      dueDate: '2026-11-15',
    });

    expect(plan.dryRunSuccess).toBe(true);
    expect(plan.category).toBe('banking_slip');
    expect(plan.riskLevel).toBe('high');
    expect(plan.requiresHumanApproval).toBe(true);
  });

  it('returns dry-run-only execution with zero external side effects in dry-run mode', async () => {
    const plan = connector.inspectAndDryRun(BANKING_SLIP_SCHEMA, {
      beneficiaryCnpj: '00000000000191',
      barcodeNumber: '00190000090123456789012345678901234567890123456',
      amount: '350.00',
      dueDate: '2026-11-20',
    });

    const result = await connector.executeAction(plan, 'dry-run');
    expect(result.status).toBe('dry-run-only');
    expect(result.receiptHash).toBeTruthy();
    expect(result.message).toContain('No external side effects');
  });

  it('blocks live execution when human-in-the-loop approval token is absent', async () => {
    const plan = connector.inspectAndDryRun(BANKING_SLIP_SCHEMA, {
      beneficiaryCnpj: '00000000000191',
      barcodeNumber: '00190000090123456789012345678901234567890123456',
      amount: '350.00',
      dueDate: '2026-11-20',
    });

    const result = await connector.executeAction(plan, 'live');
    expect(result.status).toBe('blocked');
    expect(result.message).toContain('human-in-the-loop approval token');
  });

  it('authorizes live execution when valid signed approval token is provided', async () => {
    const plan = connector.inspectAndDryRun(BANKING_SLIP_SCHEMA, {
      beneficiaryCnpj: '00000000000191',
      barcodeNumber: '00190000090123456789012345678901234567890123456',
      amount: '350.00',
      dueDate: '2026-11-20',
    });

    const result = await connector.executeAction(plan, 'live', 'appr_dual_key_sig_valid_9981');
    expect(result.status).toBe('executed');
    expect(result.mode).toBe('live');
    expect(result.receiptHash).toHaveLength(64);
  });

  it('is properly registered in ZavorthTransactionConnectorRegistryService', () => {
    const registry = new ZavorthTransactionConnectorRegistryService();
    const webAction = registry.getWebActionConnector();
    expect(webAction).toBeDefined();

    const snapshot = registry.buildSnapshot();
    const hasWebActionConnector = snapshot.connectors.some(
      (c) => c.id === 'zavorth.connector.web-action.typed',
    );
    expect(hasWebActionConnector).toBe(true);
  });
});
