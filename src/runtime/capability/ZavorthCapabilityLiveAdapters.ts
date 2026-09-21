import { logger } from '../logger.js';
import { SecureStorageService } from './SecureStorageService.js';
import { globalSurrogateTokenService } from '../security/sentinel/SurrogateTokenService.js';
import {
  ZavorthPersonalOpsOAuthService,
  type ZavorthPersonalOpsOAuthProvider,
} from './ZavorthPersonalOpsOAuthService.js';

import type {
ZavorthPersonalOpsAdapter,
  ZavorthPersonalOpsAdapterInput,
  ZavorthPersonalOpsAdapterResult,
} from './ZavorthPersonalOpsRuntimeService.js';

import {
  PERSONAL_OPS_CAPABILITY_CATALOG,
} from './personal-ops/PersonalOpsCapabilityContract.js';

import type {
  ZavorthPersonalOpsCapabilityDescriptor,
} from './personal-ops/PersonalOpsCapabilityContract.js';

type SecureStorageLike = Pick<SecureStorageService, 'readSecret' | 'writeSecret'>;

export type ZavorthPersonalOpsLiveAdapterOptions = {
  secureStorage?: SecureStorageLike;
  fetchImpl?: typeof fetch;
  oauth?: ZavorthPersonalOpsOAuthService;
  oauthClientId?: string | null;
  oauthClientSecret?: string | null;
  tenantId?: string | null;
};

type RequestOptions = {
  method?: string;
  body?: unknown;
  headers?: Record<string, string>;
};

abstract class PersonalOpsRestAdapter {
  protected readonly secureStorage: SecureStorageLike;
  protected readonly fetchImpl: typeof fetch;
  protected readonly oauth: ZavorthPersonalOpsOAuthService;
  protected readonly oauthClientId: string | null;
  protected readonly oauthClientSecret: string | null;
  protected readonly tenantId: string | null;

  protected constructor(options: ZavorthPersonalOpsLiveAdapterOptions = {}) {
    this.secureStorage = options.secureStorage || new SecureStorageService();
    this.fetchImpl = options.fetchImpl || fetch;
    this.oauth = options.oauth || new ZavorthPersonalOpsOAuthService({ fetchImpl: this.fetchImpl });
    this.oauthClientId = clean(options.oauthClientId);
    this.oauthClientSecret = clean(options.oauthClientSecret);
    this.tenantId = clean(options.tenantId);
  }

  protected abstract provider(): ZavorthPersonalOpsOAuthProvider;

  public capabilities(): readonly ZavorthPersonalOpsCapabilityDescriptor[] {
    return PERSONAL_OPS_CAPABILITY_CATALOG;
  }

  protected async requestJson(
    input: ZavorthPersonalOpsAdapterInput,
    url: string,
    options: RequestOptions = {},
  ): Promise<Record<string, unknown>> {
    const rawOrSurrogate = this.readAccessToken(input);
    const swap = globalSurrogateTokenService.performEdgeSwap(rawOrSurrogate);
    const token = swap.ok && swap.realToken ? swap.realToken : rawOrSurrogate;

    let response = await this.fetchImpl(url, {
      method: options.method || (options.body ? 'POST' : 'GET'),
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...(options.headers || {}),
      },
      ...(options.body ? { body: JSON.stringify(options.body) } : {}),
    });
    if (response.status === 401) {
      const refreshedToken = await this.tryRefreshToken(input);
      if (refreshedToken) {
        response = await this.fetchImpl(url, {
          method: options.method || (options.body ? 'POST' : 'GET'),
          headers: {
            Authorization: `Bearer ${refreshedToken}`,
            Accept: 'application/json',
            ...(options.body ? { 'Content-Type': 'application/json' } : {}),
            ...(options.headers || {}),
          },
          ...(options.body ? { body: JSON.stringify(options.body) } : {}),
        });
      }
    }
    if (!response.ok) {
      throw new Error(`personal_ops_request_failed:${response.status}`);
    }
    if (response.status === 202 || response.status === 204) {
      return {};
    }
    return readJson(response);
  }

  private readAccessToken(input: ZavorthPersonalOpsAdapterInput): string {
    if (typeof input.payload?.surrogateToken === 'string') {
      return input.payload.surrogateToken;
    }
    const accessRef = input.credentialRefs.find((ref) => /\.accessToken$/i.test(ref))
      || input.credentialRefs.find((ref) => /\.oauthToken$/i.test(ref));
    const token = accessRef ? this.secureStorage.readSecret(accessRef) : null;
    if (!token) {
      throw new Error('personal_ops_access_token_missing');
    }
    return token;
  }

  private async tryRefreshToken(input: ZavorthPersonalOpsAdapterInput): Promise<string | null> {
    if (!this.oauthClientId) {
      return null;
    }
    const refreshRef = input.credentialRefs.find((ref) => /\.refreshToken$/i.test(ref));
    const refreshToken = refreshRef ? this.secureStorage.readSecret(refreshRef) : null;
    if (!refreshRef || !refreshToken) {
      return null;
    }
    const result = await this.oauth.refreshAccessToken({
      provider: this.provider(),
      refreshToken,
      clientId: this.oauthClientId,
      clientSecret: this.oauthClientSecret,
      tenantId: this.tenantId,
    });
    const accessRef = input.credentialRefs.find((ref) => /\.accessToken$/i.test(ref));
    if (accessRef) {
      this.secureStorage.writeSecret(accessRef, result.accessToken);
    }
    if (result.refreshToken) {
      this.secureStorage.writeSecret(refreshRef, result.refreshToken);
    }
    return result.accessToken;
  }
}

export class ZavorthPersonalOpsGoogleAdapter extends PersonalOpsRestAdapter implements ZavorthPersonalOpsAdapter {
  public constructor(options: ZavorthPersonalOpsLiveAdapterOptions = {}) {
    super(options);
  }

  protected provider(): ZavorthPersonalOpsOAuthProvider {
    return 'google';
  }

  public async readEmail(input: ZavorthPersonalOpsAdapterInput): Promise<ZavorthPersonalOpsAdapterResult> {
    const url = new URL('https://gmail.googleapis.com/gmail/v1/users/me/messages');
    const maxResults = positiveInt(input.payload.maxResults, 10);
    url.searchParams.set('maxResults', String(maxResults));
    const query = clean(input.payload.query || input.payload.q);
    if (query) {
      url.searchParams.set('q', query);
    }
    const json = await this.requestJson(input, url.toString());
    const messages = Array.isArray(json.messages) ? json.messages : [];
    return {
      messageIds: messages.map((message) => readId(message)).filter(Boolean),
      count: messages.length,
      nextPageToken: clean(json.nextPageToken),
    };
  }

  public async draftEmail(input: ZavorthPersonalOpsAdapterInput): Promise<ZavorthPersonalOpsAdapterResult> {
    const json = await this.requestJson(input, 'https://gmail.googleapis.com/gmail/v1/users/me/drafts', {
      method: 'POST',
      body: {
        message: {
          raw: buildGmailRaw(input.payload),
        },
      },
    });
    return {
      draftId: clean(json.id),
      messageId: clean(record(json.message)?.id),
    };
  }

  public async sendEmail(input: ZavorthPersonalOpsAdapterInput): Promise<ZavorthPersonalOpsAdapterResult> {
    const json = await this.requestJson(input, 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
      method: 'POST',
      body: {
        raw: buildGmailRaw(input.payload),
      },
    });
    return {
      messageId: clean(json.id),
      sent: true,
    };
  }

  public async readCalendar(input: ZavorthPersonalOpsAdapterInput): Promise<ZavorthPersonalOpsAdapterResult> {
    const calendarId = encodeURIComponent(clean(input.payload.calendarId) || 'primary');
    const url = new URL(`https://www.googleapis.com/calendar/v3/calendars/${calendarId}/events`);
    appendUrlParam(url, 'timeMin', input.payload.timeMin);
    appendUrlParam(url, 'timeMax', input.payload.timeMax);
    url.searchParams.set('maxResults', String(positiveInt(input.payload.maxResults, 10)));
    const json = await this.requestJson(input, url.toString());
    const items = Array.isArray(json.items) ? json.items : [];
    return {
      eventIds: items.map((event) => readId(event)).filter(Boolean),
      count: items.length,
      nextPageToken: clean(json.nextPageToken),
    };
  }

  public async createCalendarEvent(input: ZavorthPersonalOpsAdapterInput): Promise<ZavorthPersonalOpsAdapterResult> {
    const calendarId = encodeURIComponent(clean(input.payload.calendarId) || 'primary');
    const json = await this.requestJson(input, `https://www.googleapis.com/calendar/v3/calendars/${calendarId}/events`, {
      method: 'POST',
      body: googleCalendarEvent(input.payload),
    });
    return {
      eventId: clean(json.id),
      htmlLink: clean(json.htmlLink),
    };
  }

  public async updateCalendarEvent(input: ZavorthPersonalOpsAdapterInput): Promise<ZavorthPersonalOpsAdapterResult> {
    const eventId = required(input.payload.eventId, 'google_calendar_event_id_required');
    const calendarId = encodeURIComponent(clean(input.payload.calendarId) || 'primary');
    const json = await this.requestJson(
      input,
      `https://www.googleapis.com/calendar/v3/calendars/${calendarId}/events/${encodeURIComponent(eventId)}`,
      {
        method: 'PATCH',
        body: googleCalendarEvent(input.payload),
      },
    );
    return {
      eventId: clean(json.id) || eventId,
      htmlLink: clean(json.htmlLink),
    };
  }

  public async readTasks(input: ZavorthPersonalOpsAdapterInput): Promise<ZavorthPersonalOpsAdapterResult> {
    const taskListId = encodeURIComponent(clean(input.payload.taskListId) || '@default');
    const json = await this.requestJson(input, `https://tasks.googleapis.com/tasks/v1/lists/${taskListId}/tasks`);
    const items = Array.isArray(json.items) ? json.items : [];
    return {
      taskIds: items.map((task) => readId(task)).filter(Boolean),
      count: items.length,
    };
  }

  public async createTask(input: ZavorthPersonalOpsAdapterInput): Promise<ZavorthPersonalOpsAdapterResult> {
    const taskListId = encodeURIComponent(clean(input.payload.taskListId) || '@default');
    const json = await this.requestJson(input, `https://tasks.googleapis.com/tasks/v1/lists/${taskListId}/tasks`, {
      method: 'POST',
      body: googleTask(input.payload),
    });
    return {
      taskId: clean(json.id),
      status: clean(json.status),
    };
  }

  public async updateTask(input: ZavorthPersonalOpsAdapterInput): Promise<ZavorthPersonalOpsAdapterResult> {
    const taskId = required(input.payload.taskId, 'google_task_id_required');
    const taskListId = encodeURIComponent(clean(input.payload.taskListId) || '@default');
    const json = await this.requestJson(
      input,
      `https://tasks.googleapis.com/tasks/v1/lists/${taskListId}/tasks/${encodeURIComponent(taskId)}`,
      {
        method: 'PATCH',
        body: googleTask(input.payload),
      },
    );
    return {
      taskId: clean(json.id) || taskId,
      status: clean(json.status),
    };
  }

  public async moveEmail(input: ZavorthPersonalOpsAdapterInput): Promise<ZavorthPersonalOpsAdapterResult> {
    const messageId = required(input.payload.messageId, 'google_message_id_required');
    const targetFolder = required(input.payload.targetFolder, 'google_target_folder_required');
    const json = await this.requestJson(
      input,
      `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(messageId)}/modify`,
      {
        method: 'POST',
        body: {
          addLabelIds: [targetFolder],
          removeLabelIds: ['INBOX'],
        },
      },
    );
    return {
      messageId: clean(json.id) || messageId,
      labelIds: Array.isArray(json.labelIds) ? json.labelIds : [],
    };
  }

  public async deleteEmail(input: ZavorthPersonalOpsAdapterInput): Promise<ZavorthPersonalOpsAdapterResult> {
    const messageId = required(input.payload.messageId, 'google_message_id_required');
    await this.requestJson(
      input,
      `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(messageId)}/trash`,
      { method: 'POST' },
    );
    return { messageId, deleted: true };
  }

  public async markEmailRead(input: ZavorthPersonalOpsAdapterInput): Promise<ZavorthPersonalOpsAdapterResult> {
    return this.modifyEmailLabels(input, 'google', [], ['UNREAD'], 'read');
  }

  public async markEmailUnread(input: ZavorthPersonalOpsAdapterInput): Promise<ZavorthPersonalOpsAdapterResult> {
    return this.modifyEmailLabels(input, 'google', ['UNREAD'], [], 'unread');
  }

  public async flagEmail(input: ZavorthPersonalOpsAdapterInput): Promise<ZavorthPersonalOpsAdapterResult> {
    return this.modifyEmailLabels(input, 'google', ['STARRED'], [], 'flagged');
  }

  public async unflagEmail(input: ZavorthPersonalOpsAdapterInput): Promise<ZavorthPersonalOpsAdapterResult> {
    return this.modifyEmailLabels(input, 'google', [], ['STARRED'], 'unflagged');
  }

  public async listEmailFolders(input: ZavorthPersonalOpsAdapterInput): Promise<ZavorthPersonalOpsAdapterResult> {
    const json = await this.requestJson(input, 'https://gmail.googleapis.com/gmail/v1/users/me/labels');
    const labels = Array.isArray(json.labels) ? json.labels : [];
    return {
      folders: labels
        .map((label) => ({
          id: readId(label),
          name: clean(record(label)?.name),
          type: clean(record(label)?.type),
        }))
        .filter((folder) => folder.id),
      count: labels.length,
    };
  }

  public async createEmailFolder(input: ZavorthPersonalOpsAdapterInput): Promise<ZavorthPersonalOpsAdapterResult> {
    const name = required(input.payload.name, 'google_folder_name_required');
    const json = await this.requestJson(input, 'https://gmail.googleapis.com/gmail/v1/users/me/labels', {
      method: 'POST',
      body: {
        name,
        labelListVisibility: 'labelShow',
        messageListVisibility: 'show',
      },
    });
    return {
      folderId: clean(json.id),
      name: clean(json.name) || name,
    };
  }

  public async deleteCalendarEvent(input: ZavorthPersonalOpsAdapterInput): Promise<ZavorthPersonalOpsAdapterResult> {
    const eventId = required(input.payload.eventId, 'google_calendar_event_id_required');
    const calendarId = encodeURIComponent(clean(input.payload.calendarId) || 'primary');
    await this.requestJson(
      input,
      `https://www.googleapis.com/calendar/v3/calendars/${calendarId}/events/${encodeURIComponent(eventId)}`,
      { method: 'DELETE' },
    );
    return { eventId, deleted: true };
  }

  public async getCalendarEvent(input: ZavorthPersonalOpsAdapterInput): Promise<ZavorthPersonalOpsAdapterResult> {
    const eventId = required(input.payload.eventId, 'google_calendar_event_id_required');
    const calendarId = encodeURIComponent(clean(input.payload.calendarId) || 'primary');
    const json = await this.requestJson(
      input,
      `https://www.googleapis.com/calendar/v3/calendars/${calendarId}/events/${encodeURIComponent(eventId)}`,
    );
    return {
      eventId: clean(json.id) || eventId,
      title: clean(json.summary),
      startsAt: clean(record(json.start)?.dateTime) || clean(record(json.start)?.date),
      endsAt: clean(record(json.end)?.dateTime) || clean(record(json.end)?.date),
      htmlLink: clean(json.htmlLink),
      status: clean(json.status),
    };
  }

  public async listCalendars(input: ZavorthPersonalOpsAdapterInput): Promise<ZavorthPersonalOpsAdapterResult> {
    const json = await this.requestJson(input, 'https://www.googleapis.com/calendar/v3/users/me/calendarList');
    const items = Array.isArray(json.items) ? json.items : [];
    return {
      calendars: items
        .map((calendar) => ({
          id: readId(calendar),
          name: clean(record(calendar)?.summary),
          primary: record(calendar)?.primary === true,
        }))
        .filter((calendar) => calendar.id),
      count: items.length,
    };
  }

  private async modifyEmailLabels(
    input: ZavorthPersonalOpsAdapterInput,
    providerPrefix: string,
    addLabelIds: string[],
    removeLabelIds: string[],
    state: string,
  ): Promise<ZavorthPersonalOpsAdapterResult> {
    const messageId = required(input.payload.messageId, `${providerPrefix}_message_id_required`);
    const json = await this.requestJson(
      input,
      `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(messageId)}/modify`,
      {
        method: 'POST',
        body: { addLabelIds, removeLabelIds },
      },
    );
    return { messageId: clean(json.id) || messageId, state };
  }
}

export class ZavorthPersonalOpsMicrosoftGraphAdapter extends PersonalOpsRestAdapter implements ZavorthPersonalOpsAdapter {
  public constructor(options: ZavorthPersonalOpsLiveAdapterOptions = {}) {
    super(options);
  }

  protected provider(): ZavorthPersonalOpsOAuthProvider {
    return 'microsoft';
  }

  public async readEmail(input: ZavorthPersonalOpsAdapterInput): Promise<ZavorthPersonalOpsAdapterResult> {
    const url = new URL('https://graph.microsoft.com/v1.0/me/messages');
    url.searchParams.set('$top', String(positiveInt(input.payload.maxResults, 10)));
    appendUrlParam(url, '$search', input.payload.search);
    const json = await this.requestJson(input, url.toString());
    const items = Array.isArray(json.value) ? json.value : [];
    return {
      messageIds: items.map((message) => readId(message)).filter(Boolean),
      count: items.length,
    };
  }

  public async draftEmail(input: ZavorthPersonalOpsAdapterInput): Promise<ZavorthPersonalOpsAdapterResult> {
    const json = await this.requestJson(input, 'https://graph.microsoft.com/v1.0/me/messages', {
      method: 'POST',
      body: microsoftMailMessage(input.payload),
    });
    return {
      draftId: clean(json.id),
      messageId: clean(json.id),
    };
  }

  public async sendEmail(input: ZavorthPersonalOpsAdapterInput): Promise<ZavorthPersonalOpsAdapterResult> {
    const json = await this.requestJson(input, 'https://graph.microsoft.com/v1.0/me/sendMail', {
      method: 'POST',
      body: {
        message: microsoftMailMessage(input.payload),
        saveToSentItems: input.payload.saveToSentItems !== false,
      },
    });
    return {
      messageId: clean(json.id),
      sent: true,
    };
  }

  public async readCalendar(input: ZavorthPersonalOpsAdapterInput): Promise<ZavorthPersonalOpsAdapterResult> {
    const url = new URL('https://graph.microsoft.com/v1.0/me/events');
    url.searchParams.set('$top', String(positiveInt(input.payload.maxResults, 10)));
    const json = await this.requestJson(input, url.toString());
    const items = Array.isArray(json.value) ? json.value : [];
    return {
      eventIds: items.map((event) => readId(event)).filter(Boolean),
      count: items.length,
    };
  }

  public async createCalendarEvent(input: ZavorthPersonalOpsAdapterInput): Promise<ZavorthPersonalOpsAdapterResult> {
    const json = await this.requestJson(input, 'https://graph.microsoft.com/v1.0/me/events', {
      method: 'POST',
      body: microsoftCalendarEvent(input.payload),
    });
    return {
      eventId: clean(json.id),
      webLink: clean(json.webLink),
    };
  }

  public async updateCalendarEvent(input: ZavorthPersonalOpsAdapterInput): Promise<ZavorthPersonalOpsAdapterResult> {
    const eventId = required(input.payload.eventId, 'microsoft_calendar_event_id_required');
    const json = await this.requestJson(
      input,
      `https://graph.microsoft.com/v1.0/me/events/${encodeURIComponent(eventId)}`,
      {
        method: 'PATCH',
        body: microsoftCalendarEvent(input.payload),
      },
    );
    return {
      eventId: clean(json.id) || eventId,
      webLink: clean(json.webLink),
    };
  }

  public async readTasks(input: ZavorthPersonalOpsAdapterInput): Promise<ZavorthPersonalOpsAdapterResult> {
    const listId = clean(input.payload.taskListId);
    const url = listId ? `https://graph.microsoft.com/v1.0/me/todo/lists/${encodeURIComponent(listId)}/tasks`
      : 'https://graph.microsoft.com/v1.0/me/todo/lists';
    const json = await this.requestJson(input, url);
    const items = Array.isArray(json.value) ? json.value : [];
    return {
      taskIds: items.map((task) => readId(task)).filter(Boolean),
      count: items.length,
    };
  }

  public async createTask(input: ZavorthPersonalOpsAdapterInput): Promise<ZavorthPersonalOpsAdapterResult> {
    const listId = required(input.payload.taskListId, 'microsoft_task_list_id_required');
    const json = await this.requestJson(
      input,
      `https://graph.microsoft.com/v1.0/me/todo/lists/${encodeURIComponent(listId)}/tasks`,
      {
        method: 'POST',
        body: microsoftTask(input.payload),
      },
    );
    return {
      taskId: clean(json.id),
      status: clean(json.status),
    };
  }

  public async updateTask(input: ZavorthPersonalOpsAdapterInput): Promise<ZavorthPersonalOpsAdapterResult> {
    const listId = required(input.payload.taskListId, 'microsoft_task_list_id_required');
    const taskId = required(input.payload.taskId, 'microsoft_task_id_required');
    const json = await this.requestJson(
      input,
      `https://graph.microsoft.com/v1.0/me/todo/lists/${encodeURIComponent(listId)}/tasks/${encodeURIComponent(taskId)}`,
      {
        method: 'PATCH',
        body: microsoftTask(input.payload),
      },
    );
    return {
      taskId: clean(json.id) || taskId,
      status: clean(json.status),
    };
  }

  public async moveEmail(input: ZavorthPersonalOpsAdapterInput): Promise<ZavorthPersonalOpsAdapterResult> {
    const messageId = required(input.payload.messageId, 'microsoft_message_id_required');
    const targetFolder = required(input.payload.targetFolder, 'microsoft_target_folder_required');
    const json = await this.requestJson(
      input,
      `https://graph.microsoft.com/v1.0/me/messages/${encodeURIComponent(messageId)}/move`,
      {
        method: 'POST',
        body: { destinationId: targetFolder },
      },
    );
    return {
      messageId: clean(json.id) || messageId,
      folderId: clean(json.parentFolderId) || targetFolder,
    };
  }

  public async deleteEmail(input: ZavorthPersonalOpsAdapterInput): Promise<ZavorthPersonalOpsAdapterResult> {
    const messageId = required(input.payload.messageId, 'microsoft_message_id_required');
    await this.requestJson(
      input,
      `https://graph.microsoft.com/v1.0/me/messages/${encodeURIComponent(messageId)}`,
      { method: 'DELETE' },
    );
    return { messageId, deleted: true };
  }

  public async markEmailRead(input: ZavorthPersonalOpsAdapterInput): Promise<ZavorthPersonalOpsAdapterResult> {
    return this.patchEmailReadState(input, true, 'read');
  }

  public async markEmailUnread(input: ZavorthPersonalOpsAdapterInput): Promise<ZavorthPersonalOpsAdapterResult> {
    return this.patchEmailReadState(input, false, 'unread');
  }

  public async flagEmail(input: ZavorthPersonalOpsAdapterInput): Promise<ZavorthPersonalOpsAdapterResult> {
    return this.patchEmailFlag(input, 'flagged', 'flagged');
  }

  public async unflagEmail(input: ZavorthPersonalOpsAdapterInput): Promise<ZavorthPersonalOpsAdapterResult> {
    return this.patchEmailFlag(input, 'notFlagged', 'unflagged');
  }

  public async listEmailFolders(input: ZavorthPersonalOpsAdapterInput): Promise<ZavorthPersonalOpsAdapterResult> {
    const json = await this.requestJson(input, 'https://graph.microsoft.com/v1.0/me/mailFolders');
    const items = Array.isArray(json.value) ? json.value : [];
    return {
      folders: items
        .map((folder) => ({
          id: readId(folder),
          name: clean(record(folder)?.displayName),
          totalItems: Number(record(folder)?.totalItemCount) || 0,
          unreadItems: Number(record(folder)?.unreadItemCount) || 0,
        }))
        .filter((folder) => folder.id),
      count: items.length,
    };
  }

  public async createEmailFolder(input: ZavorthPersonalOpsAdapterInput): Promise<ZavorthPersonalOpsAdapterResult> {
    const name = required(input.payload.name, 'microsoft_folder_name_required');
    const json = await this.requestJson(input, 'https://graph.microsoft.com/v1.0/me/mailFolders', {
      method: 'POST',
      body: {
        displayName: name,
        isHidden: false,
      },
    });
    return {
      folderId: clean(json.id),
      name: clean(json.displayName) || name,
    };
  }

  public async deleteCalendarEvent(input: ZavorthPersonalOpsAdapterInput): Promise<ZavorthPersonalOpsAdapterResult> {
    const eventId = required(input.payload.eventId, 'microsoft_calendar_event_id_required');
    await this.requestJson(
      input,
      `https://graph.microsoft.com/v1.0/me/events/${encodeURIComponent(eventId)}`,
      { method: 'DELETE' },
    );
    return { eventId, deleted: true };
  }

  public async getCalendarEvent(input: ZavorthPersonalOpsAdapterInput): Promise<ZavorthPersonalOpsAdapterResult> {
    const eventId = required(input.payload.eventId, 'microsoft_calendar_event_id_required');
    const json = await this.requestJson(
      input,
      `https://graph.microsoft.com/v1.0/me/events/${encodeURIComponent(eventId)}`,
    );
    return {
      eventId: clean(json.id) || eventId,
      title: clean(json.subject),
      startsAt: clean(record(json.start)?.dateTime),
      endsAt: clean(record(json.end)?.dateTime),
      webLink: clean(json.webLink),
      status: clean(json.showAs),
    };
  }

  public async listCalendars(input: ZavorthPersonalOpsAdapterInput): Promise<ZavorthPersonalOpsAdapterResult> {
    const json = await this.requestJson(input, 'https://graph.microsoft.com/v1.0/me/calendars');
    const items = Array.isArray(json.value) ? json.value : [];
    return {
      calendars: items
        .map((calendar) => ({
          id: readId(calendar),
          name: clean(record(calendar)?.name),
          primary: record(calendar)?.canEdit === true && clean(record(calendar)?.owner)?.includes('@') === false,
        }))
        .filter((calendar) => calendar.id),
      count: items.length,
    };
  }

  private async patchEmailReadState(
    input: ZavorthPersonalOpsAdapterInput,
    isRead: boolean,
    state: string,
  ): Promise<ZavorthPersonalOpsAdapterResult> {
    const messageId = required(input.payload.messageId, 'microsoft_message_id_required');
    const json = await this.requestJson(
      input,
      `https://graph.microsoft.com/v1.0/me/messages/${encodeURIComponent(messageId)}`,
      {
        method: 'PATCH',
        body: { isRead },
      },
    );
    return { messageId: clean(json.id) || messageId, state };
  }

  private async patchEmailFlag(
    input: ZavorthPersonalOpsAdapterInput,
    flagStatus: string,
    state: string,
  ): Promise<ZavorthPersonalOpsAdapterResult> {
    const messageId = required(input.payload.messageId, 'microsoft_message_id_required');
    const json = await this.requestJson(
      input,
      `https://graph.microsoft.com/v1.0/me/messages/${encodeURIComponent(messageId)}`,
      {
        method: 'PATCH',
        body: {
          flag: {
            flagStatus,
          },
        },
      },
    );
    return { messageId: clean(json.id) || messageId, state };
  }
}

async function readJson(response: Response): Promise<Record<string, unknown>> {
  try {
    const text = await response.text();
    if (!text) {
      return {};
    }
    const parsed = JSON.parse(text) as unknown;
    return record(parsed) || {};
  } catch (error: unknown) {logger.warn('[Zavorth Personal Ops Live Adapters] JSON parse failed', error); return {}; }
}

function buildGmailRaw(payload: Record<string, unknown>): string {
  const to = normalizeRecipients(payload.to).join(', ');
  const cc = normalizeRecipients(payload.cc).join(', ');
  const bcc = normalizeRecipients(payload.bcc).join(', ');
  const subject = sanitizeHeaderValue(clean(payload.subject)) || '';
  const body = clean(payload.body) || '';
  const lines = [
    to ? `To: ${to}` : '',
    cc ? `Cc: ${cc}` : '',
    bcc ? `Bcc: ${bcc}` : '',
    `Subject: ${subject}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    '',
    body,
  ].filter((line, index) => line || index > 2);
  return Buffer.from(lines.join('\r\n'), 'utf8')
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function googleCalendarEvent(payload: Record<string, unknown>): Record<string, unknown> {
  const title = clean(payload.title || payload.summary) || 'Zavorth event';
  return {
    summary: title,
    description: clean(payload.description) || undefined,
    start: dateTimeObject(payload.startsAt || payload.start || payload.startDateTime),
    end: dateTimeObject(payload.endsAt || payload.end || payload.endDateTime),
    attendees: normalizeRecipients(payload.attendees).map((email) => ({ email })),
  };
}

function microsoftCalendarEvent(payload: Record<string, unknown>): Record<string, unknown> {
  const title = clean(payload.title || payload.subject) || 'Zavorth event';
  return {
    subject: title,
    body: clean(payload.description)
      ? { contentType: 'Text', content: clean(payload.description) }
      : undefined,
    start: graphDateTime(payload.startsAt || payload.start || payload.startDateTime),
    end: graphDateTime(payload.endsAt || payload.end || payload.endDateTime),
    attendees: normalizeRecipients(payload.attendees).map((email) => ({
      emailAddress: { address: email },
      type: 'required',
    })),
  };
}

function googleTask(payload: Record<string, unknown>): Record<string, unknown> {
  return {
    title: clean(payload.title) || 'Zavorth task',
    notes: clean(payload.notes || payload.body || payload.description) || undefined,
    status: clean(payload.status) || undefined,
    due: clean(payload.due || payload.dueAt) || undefined,
  };
}

function microsoftTask(payload: Record<string, unknown>): Record<string, unknown> {
  return {
    title: clean(payload.title) || 'Zavorth task',
    body: clean(payload.body || payload.notes || payload.description)
      ? { content: clean(payload.body || payload.notes || payload.description), contentType: 'text' }
      : undefined,
    status: clean(payload.status) || undefined,
    dueDateTime: payload.due || payload.dueAt ? graphDateTime(payload.due || payload.dueAt) : undefined,
  };
}

function microsoftMailMessage(payload: Record<string, unknown>): Record<string, unknown> {
  return {
    subject: sanitizeHeaderValue(clean(payload.subject)) || '',
    body: {
      contentType: 'Text',
      content: clean(payload.body) || '',
    },
    toRecipients: normalizeRecipients(payload.to).map((address) => ({ emailAddress: { address } })),
    ccRecipients: normalizeRecipients(payload.cc).map((address) => ({ emailAddress: { address } })),
    bccRecipients: normalizeRecipients(payload.bcc).map((address) => ({ emailAddress: { address } })),
  };
}

function dateTimeObject(value: unknown): Record<string, unknown> {
  const dateTime = clean(value) || new Date().toISOString();
  return {
    dateTime,
    timeZone: 'UTC',
  };
}

function graphDateTime(value: unknown): Record<string, unknown> {
  const dateTime = clean(value) || new Date().toISOString();
  return {
    dateTime,
    timeZone: 'UTC',
  };
}

function appendUrlParam(url: URL, key: string, value: unknown): void {
  const normalized = clean(value);
  if (normalized) {
    url.searchParams.set(key, normalized);
  }
}

function normalizeRecipients(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value
      .map((entry) => sanitizeHeaderValue(clean(entry)))
      .filter((entry): entry is string => Boolean(entry));
  }
  const single = sanitizeHeaderValue(clean(value));
  return single ? [single] : [];
}

function sanitizeHeaderValue(value: string | null): string | null {
  if (!value) return null;
  const sanitized = value.replace(/[\r\n]+/g, ' ').trim();
  return sanitized || null;
}

function positiveInt(value: unknown, fallback: number): number {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? Math.min(Math.floor(number), 100) : fallback;
}

function required(value: unknown, error: string): string {
  const normalized = clean(value);
  if (!normalized) {
    throw new Error(error);
  }
  return normalized;
}

function readId(value: unknown): string | null {
  return clean(record(value)?.id);
}

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function clean(value: unknown): string | null {
  const normalized = String(value || '').trim();
  return normalized || null;
}
