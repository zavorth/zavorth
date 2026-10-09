export interface CalendarAttendee {
  name?: string;
  email: string;
  status: 'accepted' | 'declined' | 'tentative' | 'needs-action';
}

export interface UnifiedCalendarEvent {
  id: string;
  calendarId: string;
  title: string;
  description?: string;
  location?: string;
  startIso: string;
  endIso: string;
  allDay: boolean;
  status: 'confirmed' | 'tentative' | 'cancelled';
  attendees: CalendarAttendee[];
  recurrenceRule?: string;
}

export interface CreateCalendarEventInput {
  calendarId?: string;
  title: string;
  description?: string;
  location?: string;
  startIso: string;
  endIso: string;
  allDay?: boolean;
  attendees?: Array<{ name?: string; email: string }>;
}

export interface UniversalCalendarAdapter {
  readonly providerId: string;
  listEvents(range: { from: Date; to: Date }): Promise<UnifiedCalendarEvent[]>;
  createEvent(input: CreateCalendarEventInput): Promise<UnifiedCalendarEvent>;
  deleteEvent(eventId: string): Promise<boolean>;
}
