import { GoogleMailCapabilityProvider, MsGraphCapabilityProvider } from '../../../src/shared/runtime/capability/ZavorthCapabilityLiveAdapters';;
import { ZavorthCapabilityRuntime } from '../../../src/shared/runtime/capability/ZavorthCapabilityRuntime.js';

import { ZavorthRuntimeSecureIntegrationService } from '../../../src/domain/ecosystem/application/ZavorthRuntimeSecureIntegrationService.js';
import { ZavorthRuntimeStateBusService } from '../../../src/domain/infrastructure/application/ZavorthRuntimeStateBusService.js';

class MemorySecureStorage {
  public readonly secrets = new Map<string, string>();

  public writeSecret(name: string, value: string | null | undefined): boolean {
    if (!value) return false;
    this.secrets.set(name, String(value));
    return true;
  }

  public readSecret(name: string): string | null {
    return this.secrets.get(name) || null;
  }
}

function jsonResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: status >= 200 && status < 300 ? 'OK' : 'Error',
    json: async () => body,
    text: async () => JSON.stringify(body),
  } as Response;
}

describe('Capability live providers', () => {
  it('executes Gmail read through the runtime service with credential refs and approval', async () => {
    const storage = new MemorySecureStorage();
    const calls: Array<{ url: string; authorization: string | null }> = [];
    const google = new GoogleMailCapabilityProvider({ namespace: 'google-mail',
      secureStorage: storage,
      fetchImpl: async (url, init) => {
        calls.push({
          url: String(url),
          authorization: String((init?.headers as Record<string, string>)?.Authorization || ''),
        });
        return jsonResponse({ messages: [{ id: 'msg-1' }, { id: 'msg-2' }], nextPageToken: 'next' });
      },
    });
    const bus = new ZavorthRuntimeStateBusService({ now: () => new Date('2026-06-10T16:30:00.000Z') });
    const secureIntegration = new ZavorthRuntimeSecureIntegrationService({
      runtimeStateBus: bus,
      secureStorage: storage,
      now: () => new Date('2026-06-10T16:30:00.000Z'),
    });
    const service = new ZavorthCapabilityRuntime({
      runtimeStateBus: bus,
      secureIntegration,
      providers: { 'google-mail': google },
      now: () => new Date('2026-06-10T16:30:00.000Z'),
    });

    service.connect({
      provider: 'google-mail',
      accountEmail: 'ana@example.com',
      accessToken: 'google-access-token',
      approved: true,
    });
    const approval = bus.dispatch({
      type: 'sync-command',
      approved: true,
      source: 'capability-approval-test',
      payload: {
        metadata: {
          approvalScope: 'capability',
          capabilityId: 'google-mail.read',
          connectionId: 'google-mail:ana-example-com',
        },
      },
    });
    const result = await service.execute({
      capabilityId: 'google-mail.read',
      connectionId: 'google-mail:ana-example-com',
      approvalId: approval.receipt.id,
      approved: true,
      payload: { query: 'from:bob', maxResults: 2 },
    });

    expect(result.ok).toBe(true);
    expect(result.result).toMatchObject({ messageIds: ['msg-1', 'msg-2'], count: 2 });
    expect(calls[0].url).toContain('gmail.googleapis.com/gmail/v1/users/me/messages');
    expect(calls[0].url).toContain('q=from%3Abob');
    expect(calls[0].authorization).toBe('Bearer google-access-token');
    expect(JSON.stringify(result.receipt)).not.toContain('google-access-token');
  });

  it('creates Gmail drafts without calling the send endpoint', async () => {
    const storage = new MemorySecureStorage();
    storage.writeSecret('capability.email.email-ana-example-com.accessToken', 'google-access-token');
    const calls: Array<{ url: string; body: string }> = [];
    const google = new GoogleMailCapabilityProvider({ namespace: 'google-mail',
      secureStorage: storage,
      fetchImpl: async (url, init) => {
        calls.push({ url: String(url), body: String(init?.body || '') });
        return jsonResponse({ id: 'draft-123', message: { id: 'msg-draft-123' } });
      },
    });

    const result = await google.draftEmail({
      connection: { id: 'google-mail:ana-example-com', provider: 'google-mail', label: 'Gmail', status: 'configured', enabled: true, readAllowed: true, draftAllowed: true, sendRequiresApproval: true, writeRequiresApproval: true, lastReceiptId: null },
      connectionId: 'google-mail:ana-example-com',
      provider: 'google',
      operation: 'google-mail.draft',
      payload: { to: ['bob@example.com'], subject: 'Hello', body: 'private body' },
      approvalId: 'approval-draft',
      credentialRefs: ['capability.email.email-ana-example-com.accessToken'],
      requestedAt: '2026-06-10T16:30:00.000Z',
    });

    expect(result).toMatchObject({ draftId: 'draft-123', messageId: 'msg-draft-123' });
    expect(calls[0].url).toContain('/gmail/v1/users/me/drafts');
    expect(calls[0].url).not.toContain('/send');
    expect(calls[0].body).toContain('raw');
  });

  it('sanitizes Gmail MIME headers before encoding draft payloads', async () => {
    const storage = new MemorySecureStorage();
    storage.writeSecret('capability.email.email-ana-example-com.accessToken', 'google-access-token');
    const calls: Array<{ body: string }> = [];
    const google = new GoogleMailCapabilityProvider({ namespace: 'google-mail',
      secureStorage: storage,
      fetchImpl: async (_url, init) => {
        calls.push({ body: String(init?.body || '') });
        return jsonResponse({ id: 'draft-123', message: { id: 'msg-draft-123' } });
      },
    });

    await google.draftEmail({
      connection: { id: 'google-mail:ana-example-com', provider: 'google-mail', label: 'Gmail', status: 'configured', enabled: true, readAllowed: true, draftAllowed: true, sendRequiresApproval: true, writeRequiresApproval: true, lastReceiptId: null },
      connectionId: 'google-mail:ana-example-com',
      provider: 'google',
      operation: 'google-mail.draft',
      payload: {
        to: ['bob@example.com\r\nBcc: attacker@example.com'],
        subject: 'Hello\r\nX-Injected: yes',
        body: 'private body',
      },
      approvalId: 'approval-draft',
      credentialRefs: ['capability.email.email-ana-example-com.accessToken'],
      requestedAt: '2026-06-10T16:30:00.000Z',
    });

    const raw = JSON.parse(calls[0].body).message.raw;
    const decoded = Buffer.from(raw.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
    expect(decoded).toContain('To: bob@example.com Bcc: attacker@example.com');
    expect(decoded).toContain('Subject: Hello X-Injected: yes');
    expect(decoded).not.toContain('\r\nBcc: attacker@example.com');
    expect(decoded).not.toContain('\r\nX-Injected: yes');
  });

  it('refreshes expired Google access tokens once and retries the request', async () => {
    const storage = new MemorySecureStorage();
    storage.writeSecret('capability.email.email-ana-example-com.accessToken', 'expired-access');
    storage.writeSecret('capability.email.email-ana-example-com.refreshToken', 'refresh-secret');
    const calls: string[] = [];
    const google = new GoogleMailCapabilityProvider({ namespace: 'google-mail',
      secureStorage: storage,
      oauthClientId: 'google-client-id',
      fetchImpl: async (url) => {
        calls.push(String(url));
        if (String(url).includes('oauth2.googleapis.com/token')) {
          return jsonResponse({ access_token: 'fresh-access', expires_in: 3600, token_type: 'Bearer' });
        }
        return calls.filter((entry) => entry.includes('gmail.googleapis.com')).length === 1
          ? jsonResponse({ error: 'expired' }, 401)
          : jsonResponse({ messages: [{ id: 'msg-fresh' }] });
      },
    });

    const result = await google.readEmail({
      connection: { id: 'google-mail:ana-example-com', provider: 'google-mail', label: 'Gmail', status: 'configured', enabled: true, readAllowed: true, draftAllowed: true, sendRequiresApproval: true, writeRequiresApproval: true, lastReceiptId: null },
      connectionId: 'google-mail:ana-example-com',
      provider: 'google',
      operation: 'google-mail.read',
      payload: {},
      approvalId: 'approval-read',
      credentialRefs: [
        'capability.email.email-ana-example-com.accessToken',
        'capability.email.email-ana-example-com.refreshToken',
      ],
      requestedAt: '2026-06-10T16:30:00.000Z',
    });

    expect(result).toMatchObject({ messageIds: ['msg-fresh'], count: 1 });
    expect(storage.readSecret('capability.email.email-ana-example-com.accessToken')).toBe('fresh-access');
    expect(calls.filter((url) => url.includes('oauth2.googleapis.com/token'))).toHaveLength(1);
  });

  it('maps Microsoft Graph email, calendar and task operations to Graph endpoints', async () => {
    const storage = new MemorySecureStorage();
    storage.writeSecret('capability.task.task-ana-example-com.accessToken', 'graph-access-token');
    const calls: Array<{ url: string; method: string; body: string }> = [];
    const microsoft = new MsGraphCapabilityProvider({ namespace: 'ms-graph',
      secureStorage: storage,
      fetchImpl: async (url, init) => {
        calls.push({
          url: String(url),
          method: String(init?.method || 'GET'),
          body: String(init?.body || ''),
        });
        return jsonResponse({ id: 'task-updated-1', status: 'completed' });
      },
    });

    const result = await microsoft.updateTask({
      connection: { id: 'task:ana-example-com', kind: 'task', label: 'Microsoft Tasks', status: 'configured', enabled: true, readAllowed: true, draftAllowed: true, sendRequiresApproval: true, writeRequiresApproval: true, lastReceiptId: null },
      connectionId: 'task:ana-example-com',
      provider: 'microsoft',
      operation: 'google-mail.update',
      payload: { taskListId: 'list-1', taskId: 'task-1', title: 'Done', status: 'completed' },
      approvalId: 'approval-task',
      credentialRefs: ['capability.task.task-ana-example-com.accessToken'],
      requestedAt: '2026-06-10T16:30:00.000Z',
    });

    expect(result).toMatchObject({ taskId: 'task-updated-1' });
    expect(calls[0].url).toContain('graph.microsoft.com/v1.0/me/todo/lists/list-1/tasks/task-1');
    expect(calls[0].method).toBe('PATCH');
    expect(calls[0].body).toContain('"title":"Done"');
  });

  it('maps the expanded governed email and calendar operations to Gmail endpoints', async () => {
    const storage = new MemorySecureStorage();
    storage.writeSecret('capability.email.email-ana-example-com.accessToken', 'google-access-token');
    const calls: Array<{ url: string; method: string; body: string }> = [];
    const google = new GoogleMailCapabilityProvider({ namespace: 'google-mail',
      secureStorage: storage,
      fetchImpl: async (url, init) => {
        calls.push({
          url: String(url),
          method: String(init?.method || 'GET'),
          body: String(init?.body || ''),
        });
        return jsonResponse({
          id: 'resp-1',
          labels: [{ id: 'label-1', name: 'INBOX', type: 'system' }],
          items: [{ id: 'cal-1', summary: 'Primary', primary: true }],
          labelIds: ['INBOX', 'STARRED'],
        });
      },
    });
    const baseInput = {
      connection: { id: 'google-mail:ana-example-com', provider: 'google-mail', label: 'Gmail', status: 'configured', enabled: true, readAllowed: true, draftAllowed: true, sendRequiresApproval: true, writeRequiresApproval: true, lastReceiptId: null },
      connectionId: 'google-mail:ana-example-com',
      provider: 'google',
      approvalId: 'approval-batch',
      credentialRefs: ['capability.email.email-ana-example-com.accessToken'],
      requestedAt: '2026-06-10T16:30:00.000Z',
    };

    const moved = await google.moveEmail({ ...baseInput, operation: 'google-mail.move', payload: { messageId: 'msg-1', targetFolder: 'Archive' } });
    expect(calls[calls.length - 1].url).toContain('/messages/msg-1/modify');
    expect(calls[calls.length - 1].body).toContain('"addLabelIds":["Archive"]');
    expect(moved.messageId).toBe('resp-1');

    const deleted = await google.deleteEmail({ ...baseInput, operation: 'google-mail.delete', payload: { messageId: 'msg-2' } });
    expect(calls[calls.length - 1].url).toContain('/messages/msg-2/trash');
    expect(deleted).toMatchObject({ messageId: 'msg-2', deleted: true });

    await google.markEmailRead({ ...baseInput, operation: 'google-mail.mark-read', payload: { messageId: 'msg-3' } });
    expect(calls[calls.length - 1].body).toContain('"removeLabelIds":["UNREAD"]');
    await google.markEmailUnread({ ...baseInput, operation: 'google-mail.mark-unread', payload: { messageId: 'msg-3' } });
    expect(calls[calls.length - 1].body).toContain('"addLabelIds":["UNREAD"]');

    await google.flagEmail({ ...baseInput, operation: 'google-mail.flag', payload: { messageId: 'msg-4' } });
    expect(calls[calls.length - 1].body).toContain('"addLabelIds":["STARRED"]');
    await google.unflagEmail({ ...baseInput, operation: 'google-mail.unflag', payload: { messageId: 'msg-4' } });
    expect(calls[calls.length - 1].body).toContain('"removeLabelIds":["STARRED"]');

    const folders = await google.listEmailFolders({ ...baseInput, operation: 'google-mail.list-folders', payload: {} });
    expect(calls[calls.length - 1].url).toContain('/gmail/v1/users/me/labels');
    expect(folders.folders).toEqual([{ id: 'label-1', name: 'INBOX', type: 'system' }]);

    const createdFolder = await google.createEmailFolder({ ...baseInput, operation: 'google-mail.create-folder', payload: { name: 'Finance' } });
    expect(calls[calls.length - 1].url).toContain('/gmail/v1/users/me/labels');
    expect(calls[calls.length - 1].method).toBe('POST');
    expect(createdFolder.folderId).toBe('resp-1');

    const deletedEvent = await google.deleteCalendarEvent({ ...baseInput, operation: 'google-mail.delete-event', payload: { eventId: 'evt-1' } });
    expect(calls[calls.length - 1].url).toContain('/calendars/primary/events/evt-1');
    expect(calls[calls.length - 1].method).toBe('DELETE');
    expect(deletedEvent).toMatchObject({ eventId: 'evt-1', deleted: true });

    await google.getCalendarEvent({ ...baseInput, operation: 'google-mail.get-event', payload: { eventId: 'evt-2' } });
    expect(calls[calls.length - 1].url).toContain('/calendars/primary/events/evt-2');
    expect(calls[calls.length - 1].method).toBe('GET');

    const calendars = await google.listCalendars({ ...baseInput, operation: 'google-mail.list-calendars', payload: {} });
    expect(calls[calls.length - 1].url).toContain('/calendar/v3/users/me/calendarList');
    expect(calendars.calendars).toEqual([{ id: 'cal-1', name: 'Primary', primary: true }]);
  });

  it('maps the expanded governed email and calendar operations to Microsoft Graph endpoints', async () => {
    const storage = new MemorySecureStorage();
    storage.writeSecret('capability.email.email-ana-example-com.accessToken', 'graph-access-token');
    const calls: Array<{ url: string; method: string; body: string }> = [];
    const microsoft = new MsGraphCapabilityProvider({ namespace: 'ms-graph',
      secureStorage: storage,
      fetchImpl: async (url, init) => {
        calls.push({
          url: String(url),
          method: String(init?.method || 'GET'),
          body: String(init?.body || ''),
        });
        return jsonResponse({
          id: 'graph-1',
          parentFolderId: 'dst-folder',
          value: [
            { id: 'fld-1', displayName: 'Archive', totalItemCount: 4, unreadItemCount: 1 },
          ],
        });
      },
    });
    const baseInput = {
      connection: { id: 'google-mail:ana-example-com', provider: 'google-mail', label: 'Gmail', status: 'configured', enabled: true, readAllowed: true, draftAllowed: true, sendRequiresApproval: true, writeRequiresApproval: true, lastReceiptId: null },
      connectionId: 'google-mail:ana-example-com',
      provider: 'microsoft',
      approvalId: 'approval-batch',
      credentialRefs: ['capability.email.email-ana-example-com.accessToken'],
      requestedAt: '2026-06-10T16:30:00.000Z',
    };

    const moved = await microsoft.moveEmail({ ...baseInput, operation: 'google-mail.move', payload: { messageId: 'msg-1', targetFolder: 'dst-folder' } });
    expect(calls[calls.length - 1].url).toContain('/me/messages/msg-1/move');
    expect(calls[calls.length - 1].body).toContain('"destinationId":"dst-folder"');
    expect(moved.folderId).toBe('dst-folder');

    const deleted = await microsoft.deleteEmail({ ...baseInput, operation: 'google-mail.delete', payload: { messageId: 'msg-2' } });
    expect(calls[calls.length - 1].url).toContain('/me/messages/msg-2');
    expect(calls[calls.length - 1].method).toBe('DELETE');
    expect(deleted).toMatchObject({ messageId: 'msg-2', deleted: true });

    await microsoft.markEmailRead({ ...baseInput, operation: 'google-mail.mark-read', payload: { messageId: 'msg-3' } });
    expect(calls[calls.length - 1].body).toContain('"isRead":true');
    await microsoft.markEmailUnread({ ...baseInput, operation: 'google-mail.mark-unread', payload: { messageId: 'msg-3' } });
    expect(calls[calls.length - 1].body).toContain('"isRead":false');

    await microsoft.flagEmail({ ...baseInput, operation: 'google-mail.flag', payload: { messageId: 'msg-4' } });
    expect(calls[calls.length - 1].body).toContain('"flagStatus":"flagged"');
    await microsoft.unflagEmail({ ...baseInput, operation: 'google-mail.unflag', payload: { messageId: 'msg-4' } });
    expect(calls[calls.length - 1].body).toContain('"flagStatus":"notFlagged"');

    const folders = await microsoft.listEmailFolders({ ...baseInput, operation: 'google-mail.list-folders', payload: {} });
    expect(calls[calls.length - 1].url).toContain('/me/mailFolders');
    expect(folders.folders).toEqual([{ id: 'fld-1', name: 'Archive', totalItems: 4, unreadItems: 1 }]);

    const createdFolder = await microsoft.createEmailFolder({ ...baseInput, operation: 'google-mail.create-folder', payload: { name: 'Finance' } });
    expect(calls[calls.length - 1].method).toBe('POST');
    expect(calls[calls.length - 1].body).toContain('"displayName":"Finance"');
    expect(createdFolder.folderId).toBe('graph-1');

    const deletedEvent = await microsoft.deleteCalendarEvent({ ...baseInput, operation: 'google-mail.delete-event', payload: { eventId: 'evt-1' } });
    expect(calls[calls.length - 1].url).toContain('/me/events/evt-1');
    expect(calls[calls.length - 1].method).toBe('DELETE');
    expect(deletedEvent).toMatchObject({ eventId: 'evt-1', deleted: true });

    await microsoft.getCalendarEvent({ ...baseInput, operation: 'google-mail.get-event', payload: { eventId: 'evt-2' } });
    expect(calls[calls.length - 1].url).toContain('/me/events/evt-2');
    expect(calls[calls.length - 1].method).toBe('GET');

    await microsoft.listCalendars({ ...baseInput, operation: 'google-mail.list-calendars', payload: {} });
    expect(calls[calls.length - 1].url).toContain('/me/calendars');
  });
});
