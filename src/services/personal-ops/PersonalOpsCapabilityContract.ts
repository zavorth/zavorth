/**
 * Declarative capability contract for governed personal operations.
 * The catalog is the single source of truth for the canonical operation set;
 * adapters extend it by declaring additional descriptors through capabilities().
 */
export type PersonalOpsCapabilityRiskClass = 'read' | 'write' | 'send';

export type PersonalOpsCapabilityParameterType = 'string' | 'number' | 'boolean' | 'string-array';

export type PersonalOpsCapabilityParameter = {
  name: string;
  type: PersonalOpsCapabilityParameterType;
  required: boolean;
  description: string;
};

export type ZavorthPersonalOpsCapabilityDescriptor = {
  operation: string;
  kind: string;
  label: string;
  adapterMethod: string;
  riskClass: PersonalOpsCapabilityRiskClass;
  previewPolicy: 'redacted-summary';
  parameters: readonly PersonalOpsCapabilityParameter[];
};

export type PersonalOpsCapabilityHost = {
  capabilities?: () => readonly ZavorthPersonalOpsCapabilityDescriptor[];
} & Record<string, unknown>;

const CANONICAL_CAPABILITIES: readonly ZavorthPersonalOpsCapabilityDescriptor[] = [
  {
    operation: 'email.read',
    kind: 'email',
    label: 'read email',
    adapterMethod: 'readEmail',
    riskClass: 'read',
    previewPolicy: 'redacted-summary',
    parameters: [
      { name: 'query', type: 'string', required: false, description: 'Search expression used to filter messages.' },
      { name: 'maxResults', type: 'number', required: false, description: 'Maximum number of messages to return.' },
    ],
  },
  {
    operation: 'email.move',
    kind: 'email',
    label: 'move email to folder',
    adapterMethod: 'moveEmail',
    riskClass: 'write',
    previewPolicy: 'redacted-summary',
    parameters: [
      { name: 'messageId', type: 'string', required: true, description: 'Identifier of the message to move.' },
      { name: 'targetFolder', type: 'string', required: true, description: 'Destination folder or label identifier.' },
    ],
  },
  {
    operation: 'email.delete',
    kind: 'email',
    label: 'delete email',
    adapterMethod: 'deleteEmail',
    riskClass: 'write',
    previewPolicy: 'redacted-summary',
    parameters: [
      { name: 'messageId', type: 'string', required: true, description: 'Identifier of the message to delete.' },
    ],
  },
  {
    operation: 'email.mark-read',
    kind: 'email',
    label: 'mark email as read',
    adapterMethod: 'markEmailRead',
    riskClass: 'write',
    previewPolicy: 'redacted-summary',
    parameters: [
      { name: 'messageId', type: 'string', required: true, description: 'Identifier of the message to mark as read.' },
    ],
  },
  {
    operation: 'email.mark-unread',
    kind: 'email',
    label: 'mark email as unread',
    adapterMethod: 'markEmailUnread',
    riskClass: 'write',
    previewPolicy: 'redacted-summary',
    parameters: [
      { name: 'messageId', type: 'string', required: true, description: 'Identifier of the message to mark as unread.' },
    ],
  },
  {
    operation: 'email.flag',
    kind: 'email',
    label: 'flag email',
    adapterMethod: 'flagEmail',
    riskClass: 'write',
    previewPolicy: 'redacted-summary',
    parameters: [
      { name: 'messageId', type: 'string', required: true, description: 'Identifier of the message to flag.' },
    ],
  },
  {
    operation: 'email.unflag',
    kind: 'email',
    label: 'unflag email',
    adapterMethod: 'unflagEmail',
    riskClass: 'write',
    previewPolicy: 'redacted-summary',
    parameters: [
      { name: 'messageId', type: 'string', required: true, description: 'Identifier of the message to unflag.' },
    ],
  },
  {
    operation: 'email.list-folders',
    kind: 'email',
    label: 'list email folders',
    adapterMethod: 'listEmailFolders',
    riskClass: 'read',
    previewPolicy: 'redacted-summary',
    parameters: [],
  },
  {
    operation: 'email.create-folder',
    kind: 'email',
    label: 'create email folder',
    adapterMethod: 'createEmailFolder',
    riskClass: 'write',
    previewPolicy: 'redacted-summary',
    parameters: [
      { name: 'name', type: 'string', required: true, description: 'Name of the folder to create.' },
    ],
  },
  {
    operation: 'email.draft',
    kind: 'email',
    label: 'create email draft',
    adapterMethod: 'draftEmail',
    riskClass: 'write',
    previewPolicy: 'redacted-summary',
    parameters: [
      { name: 'to', type: 'string-array', required: true, description: 'Recipient email addresses.' },
      { name: 'subject', type: 'string', required: false, description: 'Draft subject line.' },
      { name: 'body', type: 'string', required: false, description: 'Draft body content.' },
    ],
  },
  {
    operation: 'email.send',
    kind: 'email',
    label: 'send email',
    adapterMethod: 'sendEmail',
    riskClass: 'send',
    previewPolicy: 'redacted-summary',
    parameters: [
      { name: 'to', type: 'string-array', required: true, description: 'Recipient email addresses.' },
      { name: 'subject', type: 'string', required: false, description: 'Message subject line.' },
      { name: 'body', type: 'string', required: false, description: 'Message body content.' },
    ],
  },
  {
    operation: 'calendar.read',
    kind: 'calendar',
    label: 'read calendar',
    adapterMethod: 'readCalendar',
    riskClass: 'read',
    previewPolicy: 'redacted-summary',
    parameters: [
      { name: 'calendarId', type: 'string', required: false, description: 'Calendar identifier; defaults to the primary calendar.' },
      { name: 'timeMin', type: 'string', required: false, description: 'ISO-8601 lower bound for events.' },
      { name: 'timeMax', type: 'string', required: false, description: 'ISO-8601 upper bound for events.' },
      { name: 'maxResults', type: 'number', required: false, description: 'Maximum number of events to return.' },
    ],
  },
  {
    operation: 'calendar.create-event',
    kind: 'calendar',
    label: 'create calendar event',
    adapterMethod: 'createCalendarEvent',
    riskClass: 'write',
    previewPolicy: 'redacted-summary',
    parameters: [
      { name: 'calendarId', type: 'string', required: false, description: 'Calendar identifier; defaults to the primary calendar.' },
      { name: 'title', type: 'string', required: true, description: 'Event title.' },
      { name: 'startsAt', type: 'string', required: false, description: 'ISO-8601 start timestamp.' },
      { name: 'endsAt', type: 'string', required: false, description: 'ISO-8601 end timestamp.' },
      { name: 'description', type: 'string', required: false, description: 'Event description.' },
    ],
  },
  {
    operation: 'calendar.update-event',
    kind: 'calendar',
    label: 'update calendar event',
    adapterMethod: 'updateCalendarEvent',
    riskClass: 'write',
    previewPolicy: 'redacted-summary',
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
    operation: 'calendar.delete-event',
    kind: 'calendar',
    label: 'delete calendar event',
    adapterMethod: 'deleteCalendarEvent',
    riskClass: 'write',
    previewPolicy: 'redacted-summary',
    parameters: [
      { name: 'calendarId', type: 'string', required: false, description: 'Calendar identifier; defaults to the primary calendar.' },
      { name: 'eventId', type: 'string', required: true, description: 'Identifier of the event to delete.' },
    ],
  },
  {
    operation: 'calendar.get-event',
    kind: 'calendar',
    label: 'get calendar event',
    adapterMethod: 'getCalendarEvent',
    riskClass: 'read',
    previewPolicy: 'redacted-summary',
    parameters: [
      { name: 'calendarId', type: 'string', required: false, description: 'Calendar identifier; defaults to the primary calendar.' },
      { name: 'eventId', type: 'string', required: true, description: 'Identifier of the event to read.' },
    ],
  },
  {
    operation: 'calendar.list-calendars',
    kind: 'calendar',
    label: 'list calendars',
    adapterMethod: 'listCalendars',
    riskClass: 'read',
    previewPolicy: 'redacted-summary',
    parameters: [],
  },
  {
    operation: 'task.read',
    kind: 'task',
    label: 'read tasks',
    adapterMethod: 'readTasks',
    riskClass: 'read',
    previewPolicy: 'redacted-summary',
    parameters: [
      { name: 'taskListId', type: 'string', required: false, description: 'Task list identifier; defaults to the primary list.' },
    ],
  },
  {
    operation: 'task.create',
    kind: 'task',
    label: 'create task',
    adapterMethod: 'createTask',
    riskClass: 'write',
    previewPolicy: 'redacted-summary',
    parameters: [
      { name: 'taskListId', type: 'string', required: false, description: 'Task list identifier; defaults to the primary list.' },
      { name: 'title', type: 'string', required: true, description: 'Task title.' },
      { name: 'notes', type: 'string', required: false, description: 'Task notes or details.' },
      { name: 'due', type: 'string', required: false, description: 'ISO-8601 due date.' },
    ],
  },
  {
    operation: 'task.update',
    kind: 'task',
    label: 'update task',
    adapterMethod: 'updateTask',
    riskClass: 'write',
    previewPolicy: 'redacted-summary',
    parameters: [
      { name: 'taskListId', type: 'string', required: false, description: 'Task list identifier; defaults to the primary list.' },
      { name: 'taskId', type: 'string', required: true, description: 'Identifier of the task to update.' },
      { name: 'title', type: 'string', required: false, description: 'Replacement task title.' },
      { name: 'status', type: 'string', required: false, description: 'Replacement task status.' },
    ],
  },
];

export const PERSONAL_OPS_CAPABILITY_CATALOG: readonly ZavorthPersonalOpsCapabilityDescriptor[]
  = Object.freeze([...CANONICAL_CAPABILITIES]);

export function resolvePersonalOpsCapability(operation: string): ZavorthPersonalOpsCapabilityDescriptor | null {
  return PERSONAL_OPS_CAPABILITY_CATALOG.find((capability) => capability.operation === operation) || null;
}

export function adapterSupportsCapability(
  adapter: PersonalOpsCapabilityHost,
  capability: ZavorthPersonalOpsCapabilityDescriptor,
): boolean {
  const declared = adapter.capabilities?.();
  if (declared && !declared.some((entry) => entry.operation === capability.operation)) {
    return false;
  }
  return typeof adapter[capability.adapterMethod] === 'function';
}
