import {
  SemanticCapabilityRiskScorer,
  type RiskScoringContext,
} from '../../../../src/domain/ecosystem/external-agents/scoring/SemanticCapabilityRiskScorer.js';

describe('SemanticCapabilityRiskScorer (Decoupled Semantic Risk Assessment)', () => {
  const scorer = new SemanticCapabilityRiskScorer();

  it('avoids false positives on words like "dropdown" and scores them low risk', () => {
    const context: RiskScoringContext = {
      name: 'render_dropdown_menu',
      description: 'Render UI component dropdown for user selection',
      kind: 'tool',
    };

    expect(scorer.computeRisk(context)).toBe('low');
    expect(scorer.isExecutable(context)).toBe(false);
  });

  it('identifies genuine destructive operations using word boundaries as high risk', () => {
    const context: RiskScoringContext = {
      name: 'drop_database_table',
      description: 'Permanently drop and delete SQL table',
      kind: 'tool',
    };

    expect(scorer.computeRisk(context)).toBe('high');
  });

  it('scores mutating operations without destructive effects as medium risk', () => {
    const context: RiskScoringContext = {
      name: 'update_user_profile',
      description: 'Update phone number and address in user profile',
      kind: 'tool',
    };

    expect(scorer.computeRisk(context)).toBe('medium');
  });

  it('forces high risk and executable when requiresApproval or isDestructive is set', () => {
    const context: RiskScoringContext = {
      name: 'harmless_name',
      requiresApproval: true,
    };

    expect(scorer.computeRisk(context)).toBe('high');
    expect(scorer.isExecutable(context)).toBe(true);
  });

  it('forces low risk and non-executable for resources and read-only operations', () => {
    const resourceContext: RiskScoringContext = {
      name: 'delete_log_archive_reference',
      kind: 'resource',
    };
    expect(scorer.computeRisk(resourceContext)).toBe('low');
    expect(scorer.isExecutable(resourceContext)).toBe(false);

    const readOnlyContext: RiskScoringContext = {
      name: 'read_status',
      isReadOnly: true,
    };
    expect(scorer.computeRisk(readOnlyContext)).toBe('low');
  });

  it('detects executable parameters inside JSON input schemas', () => {
    const context: RiskScoringContext = {
      name: 'runner',
      inputSchema: {
        type: 'object',
        properties: {
          cmd: { type: 'string' },
          timeout: { type: 'number' },
        },
      },
    };

    expect(scorer.computeRisk(context)).toBe('high');
    expect(scorer.isExecutable(context)).toBe(true);
  });

  it('respects schema readOnly/destructive semantics', () => {
    const readOnlySchemaContext: RiskScoringContext = {
      name: 'fetch_data',
      inputSchema: {
        readOnly: true,
      },
    };
    expect(scorer.computeRisk(readOnlySchemaContext)).toBe('low');

    const destructiveSchemaContext: RiskScoringContext = {
      name: 'purge_items',
      inputSchema: {
        destructive: true,
      },
    };
    expect(scorer.computeRisk(destructiveSchemaContext)).toBe('high');
  });

  it('supports custom policy overrides for high and low risk names', () => {
    const customHighContext: RiskScoringContext = {
      name: 'harmless_operation',
      customPolicyRules: {
        highRiskNames: ['harmless_operation'],
      },
    };
    expect(scorer.computeRisk(customHighContext)).toBe('high');

    const customLowContext: RiskScoringContext = {
      name: 'delete_cached_preview',
      customPolicyRules: {
        lowRiskNames: ['delete_cached_preview'],
      },
    };
    expect(scorer.computeRisk(customLowContext)).toBe('low');
  });
});
