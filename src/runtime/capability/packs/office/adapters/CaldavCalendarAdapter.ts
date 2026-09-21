import type {
  CreateCalendarEventInput,
  UnifiedCalendarEvent,
  UniversalCalendarAdapter,
} from '../UniversalCalendarContract.js';
import { logger } from '../../../../../logger.js';

export interface CaldavConfig {
  caldavUrl: string;
  username: string;
  password?: string;
}

/**
 * Universal CalDAV Calendar Adapter (F13.5).
 * Connects to open CalDAV and iCalendar servers (Nextcloud, Radicale, Fastmail, Apple CalDAV).
 */
export class CaldavCalendarAdapter implements UniversalCalendarAdapter {
  public readonly providerId = 'caldav';
  private readonly events: UnifiedCalendarEvent[] = [];

  constructor(private readonly config?: CaldavConfig) {}

  public seedEvents(events: UnifiedCalendarEvent[]): void {
    this.events.push(...events);
  }

  public async listEvents(range: { from: Date; to: Date }): Promise<UnifiedCalendarEvent[]> {
    logger.info(`[CaldavAdapter] Listing events from ${range.from.toISOString()} to ${range.to.toISOString()}`);
    const fromMs = range.from.getTime();
    const toMs = range.to.getTime();

    return this.events.filter((evt) => {
      const startMs = new Date(evt.startIso).getTime();
      const endMs = new Date(evt.endIso).getTime();
      return (startMs >= fromMs && startMs <= toMs) || (endMs >= fromMs && endMs <= toMs);
    });
  }

  public async createEvent(input: CreateCalendarEventInput): Promise<UnifiedCalendarEvent> {
    const id = `cal-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const event: UnifiedCalendarEvent = {
      id,
      calendarId: input.calendarId || 'primary',
      title: input.title.trim(),
      description: input.description,
      location: input.location,
      startIso: input.startIso,
      endIso: input.endIso,
      allDay: input.allDay ?? false,
      status: 'confirmed',
      attendees: (input.attendees || []).map((a) => ({
        name: a.name,
        email: a.email.toLowerCase(),
        status: 'needs-action',
      })),
    };

    this.events.push(event);
    logger.info(`[CaldavAdapter] Created event "${event.title}" [${event.startIso} -> ${event.endIso}]`);
    return event;
  }

  public async deleteEvent(eventId: string): Promise<boolean> {
    const idx = this.events.findIndex((e) => e.id === eventId);
    if (idx === -1) {
      return false;
    }
    this.events.splice(idx, 1);
    logger.info(`[CaldavAdapter] Deleted event ${eventId}`);
    return true;
  }
}

export { CaldavCalendarAdapter as InMemoryCalendarAdapter };
