import { PtyInputPolicyService } from '../../../../../src/domain/surface/infrastructure/terminal/PtyInputPolicyService';
import { WorkspaceTaskMandateService } from '../../../../../src/domain/execution/application/WorkspaceTaskMandateService.js';
import { Database } from '../../../../../src/shared/infrastructure/storage/Database';

describe('PtyInputPolicyService', () => {
  let service: PtyInputPolicyService;

  beforeAll(async () => {
    const db = await Database.getInstance();
    const mandateService = new WorkspaceTaskMandateService(db);
    service = new PtyInputPolicyService(mandateService);
  });

  it('blocks dangerous inputs like rm -rf /', () => {
    const result = service.classifyInput('ws1', 'rm -rf /', true, '.');
    expect(result.blocked).toBe(true);
    expect(result.riskLevel).toBe('CRITICAL');
    expect(result.strongConfirmationRequired).toBe(true);
  });

  it('flags npm install as HIGH risk', () => {
    const result = service.classifyInput('ws1', 'npm install express', true, '.');
    expect(result.riskLevel).toBe('HIGH');
  });
});
