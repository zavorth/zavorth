import {
  FORGE_ISOLATION_STEPS,
  describeIsolationStep,
} from '../../../src/domain/personas/Forge.js';
import { SPARK_ISOLATION_TO_SECURITY_LEVEL } from '../../../src/domain/ecosystem/sparks/application/services/SparkExecutor.js';

describe('Forge isolation stays inside the central Spark taxonomy', () => {
  it('maps every forge step to a central CRM security level', () => {
    for (const step of FORGE_ISOLATION_STEPS) {
      const expected = SPARK_ISOLATION_TO_SECURITY_LEVEL[step];
      expect(expected).toBeDefined();
      expect(describeIsolationStep(step).securityLevel).toBe(expected as string);
    }
  });

  it('rejects unknown steps instead of downgrading', () => {
    expect(() => describeIsolationStep('nope' as never)).toThrow('Unknown forge isolation step');
  });
});
