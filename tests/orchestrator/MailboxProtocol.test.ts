import { MailboxProtocol } from '../../src/domain/execution/orchestrator/MailboxProtocol';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


function createTask() {
  return asPartial({
    task_id: 'task-mailbox-1',
    normalized_message: 'corrija o arquivo atual',
    workspace: 'core',
  });
}

describe('MailboxProtocol', () => {
  const originalMailboxPath = process.env.ZAVORTH_MAILBOX_PATH;

  afterEach(() => {
    if (originalMailboxPath === undefined) {
      delete process.env.ZAVORTH_MAILBOX_PATH;
    } else {
      process.env.ZAVORTH_MAILBOX_PATH = originalMailboxPath;
    }
  });

  it('builds a signed payload that can be verified by the watcher side', () => {
    const protocol = new MailboxProtocol({
      secret: 'mailbox-test-secret',
      allowLegacy: false,
      maxAgeMs: 60_000,
    });

    const payload = protocol.buildDispatchPayload(createTask(), 'ZAVORTH_BRIDGE');
    const result = protocol.parseAndVerify(payload);

    expect(result.accepted).toBe(true);
    if (!result.accepted) {
      throw new Error(result.reason);
    }

    expect(result.envelope.taskId).toBe('task-mailbox-1');
    expect(result.envelope.prompt).toBe('corrija o arquivo atual');
    expect(result.envelope.workspace).toBe('core');
    expect(result.envelope.legacy).toBe(false);
  });

  it('rejects tampered payloads whose signature no longer matches', () => {
    const protocol = new MailboxProtocol({
      secret: 'mailbox-test-secret',
      allowLegacy: false,
      maxAgeMs: 60_000,
    });

    const payload = protocol.buildDispatchPayload(createTask(), 'ZAVORTH_BRIDGE');
    const tampered = payload.replace(
      '[PROMPT_B64: Y29ycmlqYSBvIGFycXVpdm8gYXR1YWw=]',
      '[PROMPT_B64: YXBhZ3VlIHR1ZG8=]',
    );
    const result = protocol.parseAndVerify(tampered);

    expect(result.accepted).toBe(false);
    if (result.accepted) {
      throw new Error('payload should have been rejected');
    }

    expect(result.reason).toContain('invalid signature');
  });

  it('rejects legacy unsigned payloads by default', () => {
    const protocol = new MailboxProtocol({
      secret: 'mailbox-test-secret',
      allowLegacy: false,
      maxAgeMs: 60_000,
    });

    const legacyPayload = [
      '[SENDER: TELEGRAM_USER]',
      '[AGENT: ZAVORTH_BRIDGE]',
      '[ACTION: PLAN_AND_EXECUTE]',
      '[TASK_ID: legacy-task]',
      '[PROMPT: corrija isso]',
      '[WORKSPACE: AUTO]',
      '---',
      '[END_OF_MESSAGE]',
      '',
    ].join('\n');
    const result = protocol.parseAndVerify(legacyPayload);

    expect(result.accepted).toBe(false);
    if (result.accepted) {
      throw new Error('legacy payload should have been rejected');
    }

    expect(result.reason).toContain('missing signature');
  });

  it('rejects payloads without the end-of-message marker', () => {
    const protocol = new MailboxProtocol({
      secret: 'mailbox-test-secret',
      allowLegacy: false,
      maxAgeMs: 60_000,
    });

    const payload = protocol.buildDispatchPayload(createTask(), 'ZAVORTH_BRIDGE').replace('[END_OF_MESSAGE]\n', '');
    const result = protocol.parseAndVerify(payload);

    expect(result.accepted).toBe(false);
    if (result.accepted) {
      throw new Error('payload should have been rejected');
    }

    expect(result.reason).toContain('missing end marker');
  });

  it('defaults the legacy mailbox path to the project data directory', () => {
    delete process.env.ZAVORTH_MAILBOX_PATH;

    const mailboxPath = MailboxProtocol.resolveMailboxPath();

    expect(mailboxPath.replace(/\\/g, '/')).toContain('/data/agent-bridge/mailbox/legacy/caixa_zavorthBridge.txt');
  });
});
