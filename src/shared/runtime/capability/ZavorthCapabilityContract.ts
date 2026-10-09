/**
 * Universal capability contract. Every external thing Zavorth can do for the
 * user is a capability declared by a provider (builtin, MCP server, plugin or
 * physical transport). There is no special ontology: ids are namespaced by the
 * provider (`google-mail.send`, `ms-graph.create_event`).
 */

export type CapabilityRiskClass = 'read' | 'write' | 'send';

export type CapabilityParameterType = 'string' | 'number' | 'boolean' | 'string-array';

export type CapabilityParameter = {
  name: string;
  type: CapabilityParameterType;
  required: boolean;
  description: string;
};

export type ZavorthCapabilityDescriptor = {
  /** Fully namespaced capability id, e.g. `google-mail.send`. */
  id: string;
  provider: string;
  label: string;
  /** Method name on the provider implementation. */
  adapterMethod: string;
  riskClass: CapabilityRiskClass;
  previewPolicy: 'redacted-summary';
  parameters: readonly CapabilityParameter[];
};

export type CapabilityProviderHost = {
  capabilities?: () => readonly ZavorthCapabilityDescriptor[];
} & Record<string, unknown>;

type CapabilityTemplate = {
  operation: string;
  label: string;
  adapterMethod: string;
  riskClass: CapabilityRiskClass;
  parameters: readonly CapabilityParameter[];
};

const MONEY_ACCOUNT_PARAMETER: CapabilityParameter = {
  name: 'accountId',
  type: 'string',
  required: false,
  description: 'Alias of the connected account that owns the capability.',
};

const MAIL_CAPABILITIES: readonly CapabilityTemplate[] = [
  {
    operation: 'read',
    label: 'read messages',
    adapterMethod: 'readEmail',
    riskClass: 'read',
    parameters: [
      { name: 'query', type: 'string', required: false, description: 'Search expression used to filter messages.' },
      { name: 'maxResults', type: 'number', required: false, description: 'Maximum number of messages to return.' },
    ],
  },
  {
    operation: 'draft',
    label: 'create message draft',
    adapterMethod: 'draftEmail',
    riskClass: 'write',
    parameters: [
      { name: 'to', type: 'string-array', required: true, description: 'Recipient addresses.' },
      { name: 'subject', type: 'string', required: false, description: 'Draft subject line.' },
      { name: 'body', type: 'string', required: false, description: 'Draft body content.' },
    ],
  },
  {
    operation: 'send',
    label: 'send message',
    adapterMethod: 'sendEmail',
    riskClass: 'send',
    parameters: [
      { name: 'to', type: 'string-array', required: true, description: 'Recipient addresses.' },
      { name: 'subject', type: 'string', required: false, description: 'Message subject line.' },
      { name: 'body', type: 'string', required: false, description: 'Message body content.' },
    ],
  },
  {
    operation: 'move',
    label: 'move message to folder',
    adapterMethod: 'moveEmail',
    riskClass: 'write',
    parameters: [
      { name: 'messageId', type: 'string', required: true, description: 'Identifier of the message to move.' },
      { name: 'targetFolder', type: 'string', required: true, description: 'Destination folder or label identifier.' },
    ],
  },
  {
    operation: 'delete',
    label: 'delete message',
    adapterMethod: 'deleteEmail',
    riskClass: 'write',
    parameters: [
      { name: 'messageId', type: 'string', required: true, description: 'Identifier of the message to delete.' },
    ],
  },
  {
    operation: 'mark_read',
    label: 'mark message as read',
    adapterMethod: 'markEmailRead',
    riskClass: 'write',
    parameters: [
      { name: 'messageId', type: 'string', required: true, description: 'Identifier of the message to mark as read.' },
    ],
  },
  {
    operation: 'mark_unread',
    label: 'mark message as unread',
    adapterMethod: 'markEmailUnread',
    riskClass: 'write',
    parameters: [
      { name: 'messageId', type: 'string', required: true, description: 'Identifier of the message to mark as unread.' },
    ],
  },
  {
    operation: 'flag',
    label: 'flag message',
    adapterMethod: 'flagEmail',
    riskClass: 'write',
    parameters: [
      { name: 'messageId', type: 'string', required: true, description: 'Identifier of the message to flag.' },
    ],
  },
  {
    operation: 'unflag',
    label: 'unflag message',
    adapterMethod: 'unflagEmail',
    riskClass: 'write',
    parameters: [
      { name: 'messageId', type: 'string', required: true, description: 'Identifier of the message to unflag.' },
    ],
  },
  {
    operation: 'list_folders',
    label: 'list mail folders',
    adapterMethod: 'listEmailFolders',
    riskClass: 'read',
    parameters: [],
  },
  {
    operation: 'create_folder',
    label: 'create mail folder',
    adapterMethod: 'createEmailFolder',
    riskClass: 'write',
    parameters: [
      { name: 'name', type: 'string', required: true, description: 'Name of the folder to create.' },
    ],
  },
];

const CALENDAR_CAPABILITIES: readonly CapabilityTemplate[] = [
  {
    operation: 'read_events',
    label: 'read calendar events',
    adapterMethod: 'readCalendar',
    riskClass: 'read',
    parameters: [
      { name: 'calendarId', type: 'string', required: false, description: 'Calendar identifier; defaults to the primary calendar.' },
      { name: 'timeMin', type: 'string', required: false, description: 'ISO-8601 lower bound for events.' },
      { name: 'timeMax', type: 'string', required: false, description: 'ISO-8601 upper bound for events.' },
      { name: 'maxResults', type: 'number', required: false, description: 'Maximum number of events to return.' },
    ],
  },
  {
    operation: 'create_event',
    label: 'create calendar event',
    adapterMethod: 'createCalendarEvent',
    riskClass: 'write',
    parameters: [
      { name: 'calendarId', type: 'string', required: false, description: 'Calendar identifier; defaults to the primary calendar.' },
      { name: 'title', type: 'string', required: true, description: 'Event title.' },
      { name: 'startsAt', type: 'string', required: false, description: 'ISO-8601 start timestamp.' },
      { name: 'endsAt', type: 'string', required: false, description: 'ISO-8601 end timestamp.' },
      { name: 'description', type: 'string', required: false, description: 'Event description.' },
    ],
  },
  {
    operation: 'update_event',
    label: 'update calendar event',
    adapterMethod: 'updateCalendarEvent',
    riskClass: 'write',
    parameters: [
      { name: 'calendarId', type: 'string', required: false, description: 'Calendar identifier; defaults to the primary calendar.' },
      { name: 'eventId', type: 'string', required: true, description: 'Identifier of the event to update.' },
      { name: 'title', type: 'string', required: false, description: 'Replacement event title.' },
      { name: 'startsAt', type: 'string', required: false, description: 'Replacement start timestamp.' },
      { name: 'endsAt', type: 'string', required: false, description: 'Replacement end timestamp.' },
      { name: 'description', type: 'string', required: false, description: 'Replacement event description.' },
    ],
  },
  {
    operation: 'delete_event',
    label: 'delete calendar event',
    adapterMethod: 'deleteCalendarEvent',
    riskClass: 'write',
    parameters: [
      { name: 'calendarId', type: 'string', required: false, description: 'Calendar identifier; defaults to the primary calendar.' },
      { name: 'eventId', type: 'string', required: true, description: 'Identifier of the event to delete.' },
    ],
  },
  {
    operation: 'get_event',
    label: 'get calendar event',
    adapterMethod: 'getCalendarEvent',
    riskClass: 'read',
    parameters: [
      { name: 'calendarId', type: 'string', required: false, description: 'Calendar identifier; defaults to the primary calendar.' },
      { name: 'eventId', type: 'string', required: true, description: 'Identifier of the event to read.' },
    ],
  },
  {
    operation: 'list_calendars',
    label: 'list calendars',
    adapterMethod: 'listCalendars',
    riskClass: 'read',
    parameters: [],
  },
];

const TASK_CAPABILITIES: readonly CapabilityTemplate[] = [
  {
    operation: 'read_tasks',
    label: 'read tasks',
    adapterMethod: 'readTasks',
    riskClass: 'read',
    parameters: [
      { name: 'taskListId', type: 'string', required: false, description: 'Task list identifier; defaults to the primary list.' },
    ],
  },
  {
    operation: 'create_task',
    label: 'create task',
    adapterMethod: 'createTask',
    riskClass: 'write',
    parameters: [
      { name: 'taskListId', type: 'string', required: false, description: 'Task list identifier; defaults to the primary list.' },
      { name: 'title', type: 'string', required: true, description: 'Task title.' },
      { name: 'notes', type: 'string', required: false, description: 'Task notes or details.' },
      { name: 'due', type: 'string', required: false, description: 'ISO-8601 due date.' },
    ],
  },
  {
    operation: 'update_task',
    label: 'update task',
    adapterMethod: 'updateTask',
    riskClass: 'write',
    parameters: [
      { name: 'taskListId', type: 'string', required: false, description: 'Task list identifier; defaults to the primary list.' },
      { name: 'taskId', type: 'string', required: true, description: 'Identifier of the task to update.' },
      { name: 'title', type: 'string', required: false, description: 'Replacement task title.' },
      { name: 'status', type: 'string', required: false, description: 'Replacement task status.' },
    ],
  },
];

const BUILTIN_TEMPLATES: readonly CapabilityTemplate[] = Object.freeze([
  ...MAIL_CAPABILITIES,
  ...CALENDAR_CAPABILITIES,
  ...TASK_CAPABILITIES,
]);

export function buildNamespacedCapabilities(namespace: string): readonly ZavorthCapabilityDescriptor[] {
  return Object.freeze(
    BUILTIN_TEMPLATES.map((template) => ({
      id: `${namespace}.${template.operation}`,
      provider: namespace,
      label: `${namespace}: ${template.label}`,
      adapterMethod: template.adapterMethod,
      riskClass: template.riskClass,
      previewPolicy: 'redacted-summary' as const,
      parameters: Object.freeze([MONEY_ACCOUNT_PARAMETER, ...template.parameters]),
    })),
  );
}

export function providerSupportsCapability(
  provider: CapabilityProviderHost,
  capability: ZavorthCapabilityDescriptor,
): boolean {
  const declared = provider.capabilities?.();
  if (declared && !declared.some((entry) => entry.id === capability.id)) {
    return false;
  }
  return typeof provider[capability.adapterMethod] === 'function';
}
