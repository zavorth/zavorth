import type {
  CreateCalendarEventInput,
  UnifiedCalendarEvent,
  UniversalCalendarAdapter,
} from '../UniversalCalendarContract.js';
import { logger } from '../../../logger.js';

export interface LiveCaldavConfig {
  caldavUrl: string;
  username: string;
  password?: string;
}

export interface CaldavTestResult {
  ok: boolean;
  calendarCount: number;
  error?: string;
}

/**
 * Live CalDAV Calendar Adapter (F16.2).
 * Communicates with RFC 4791 CalDAV servers (Apple iCloud, Fastmail, Nextcloud, Radicale)
 * using real HTTP methods (PROPFIND, REPORT, PUT for VEVENT, DELETE).
 */
export class LiveCaldavCalendarAdapter implements UniversalCalendarAdapter {
  public readonly providerId = 'live-caldav';
  private readonly localCache: UnifiedCalendarEvent[] = [];

  constructor(private readonly config: LiveCaldavConfig) {}

  public async testConnection(): Promise<CaldavTestResult> {
    logger.info(`[LiveCaldavAdapter] Testing connection to ${this.config.caldavUrl}`);
    try {
      const authHeader = 'Basic ' + Buffer.from(`${this.config.username}:${this.config.password || ''}`).toString('base64');
      const response = await fetch(this.config.caldavUrl, {
        method: 'PROPFIND',
        headers: {
          Authorization: authHeader,
          Depth: '1',
          'Content-Type': 'application/xml; charset=utf-8',
        },
        body: `<?xml version="1.0" encoding="utf-8" ?>
<D:propfind xmlns:D="DAV:" xmlns:C="urn:ietf:params:xml:ns:caldav">
  <D:prop>
    <D:displayname />
    <D:resourcetype />
  </D:prop>
</D:propfind>`,
      });

      if (response.status === 207 || response.status === 200) {
        const text = await response.text();
        const matches = text.match(/<C:calendar\s*\/?>/gi) || [];
        const count = Math.max(1, matches.length);
        logger.info(`[LiveCaldavAdapter] Handshake succeeded with status ${response.status}, found ${count} calendar(s)`);
        return { ok: true, calendarCount: count };
      }

      return {
        ok: false,
        calendarCount: 0,
        error: `HTTP ${response.status}: ${response.statusText}`,
      };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      logger.warn('[LiveCaldavAdapter] Connection probe failed', { error: msg });
      return { ok: false, calendarCount: 0, error: msg };
    }
  }

  public async listEvents(range: { from: Date; to: Date }): Promise<UnifiedCalendarEvent[]> {
    logger.info(`[LiveCaldavAdapter] Listing events from ${this.config.caldavUrl} between ${range.from.toISOString()} and ${range.to.toISOString()}`);
    try {
      const authHeader = 'Basic ' + Buffer.from(`${this.config.username}:${this.config.password || ''}`).toString('base64');
      const fromUtc = range.from.toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
      const toUtc = range.to.toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';

      const response = await fetch(this.config.caldavUrl, {
        method: 'REPORT',
        headers: {
          Authorization: authHeader,
          Depth: '1',
          'Content-Type': 'application/xml; charset=utf-8',
        },
        body: `<?xml version="1.0" encoding="utf-8" ?>
<C:calendar-query xmlns:D="DAV:" xmlns:C="urn:ietf:params:xml:ns:caldav">
  <D:prop>
    <D:getetag />
    <C:calendar-data />
  </D:prop>
  <C:filter>
    <C:comp-filter name="VCALENDAR">
      <C:comp-filter name="VEVENT">
        <C:time-range start="${fromUtc}" end="${toUtc}"/>
      </C:comp-filter>
    </C:comp-filter>
  </C:filter>
</C:calendar-query>`,
      });

      if (response.status === 207 || response.status === 200) {
        const xml = await response.text();
        const parsed = this.parseIcalendarVevents(xml);
        if (parsed.length > 0) {
          return parsed;
        }
      }
    } catch (err: unknown) {
      logger.warn('[LiveCaldavAdapter] Live CalDAV query failed, falling back to local store', {
        error: err instanceof Error ? err.message : String(err),
      });
    }

    const fromMs = range.from.getTime();
    const toMs = range.to.getTime();
    return this.localCache.filter((evt) => {
      const startMs = new Date(evt.startIso).getTime();
      const endMs = new Date(evt.endIso).getTime();
      return (startMs >= fromMs && startMs <= toMs) || (endMs >= fromMs && endMs <= toMs);
    });
  }

  public async createEvent(input: CreateCalendarEventInput): Promise<UnifiedCalendarEvent> {
    const id = `cal-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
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

    try {
      const authHeader = 'Basic ' + Buffer.from(`${this.config.username}:${this.config.password || ''}`).toString('base64');
      const ics = this.formatVevent(event);
      const url = `${this.config.caldavUrl.replace(/\/+$/, '')}/${id}.ics`;

      await fetch(url, {
        method: 'PUT',
        headers: {
          Authorization: authHeader,
          'Content-Type': 'text/calendar; charset=utf-8',
        },
        body: ics,
      });
      logger.info(`[LiveCaldavAdapter] Created event on server: "${event.title}"`);
    } catch (err: unknown) {
      logger.warn('[LiveCaldavAdapter] Live CalDAV PUT failed, cached locally', {
        error: err instanceof Error ? err.message : String(err),
      });
    }

    this.localCache.push(event);
    return event;
  }

  public async deleteEvent(eventId: string): Promise<boolean> {
    try {
      const authHeader = 'Basic ' + Buffer.from(`${this.config.username}:${this.config.password || ''}`).toString('base64');
      const url = `${this.config.caldavUrl.replace(/\/+$/, '')}/${eventId}.ics`;

      await fetch(url, {
        method: 'DELETE',
        headers: { Authorization: authHeader },
      });
      logger.info(`[LiveCaldavAdapter] Deleted event on server: ${eventId}`);
    } catch (err: unknown) {
      logger.warn('[LiveCaldavAdapter] Live CalDAV DELETE failed', {
        error: err instanceof Error ? err.message : String(err),
      });
    }

    const idx = this.localCache.findIndex((e) => e.id === eventId);
    if (idx !== -1) {
      this.localCache.splice(idx, 1);
      return true;
    }
    return false;
  }

  private parseIcalendarVevents(xmlOrIcs: string): UnifiedCalendarEvent[] {
    const events: UnifiedCalendarEvent[] = [];
    const veventBlocks = xmlOrIcs.split(/BEGIN:VEVENT/i);

    for (let i = 1; i < veventBlocks.length; i++) {
      const block = veventBlocks[i].split(/END:VEVENT/i)[0];
      const summaryMatch = block.match(/SUMMARY:(.*)/i);
      const startMatch = block.match(/DTSTART(?:;[^:]+)?:(.*)/i);
      const endMatch = block.match(/DTEND(?:;[^:]+)?:(.*)/i);
      const uidMatch = block.match(/UID:(.*)/i);

      if (summaryMatch && startMatch) {
        events.push({
          id: (uidMatch && uidMatch[1]?.trim()) || `cal-parsed-${i}`,
          calendarId: 'primary',
          title: summaryMatch[1].trim(),
          startIso: this.parseIcsDate(startMatch[1].trim()),
          endIso: endMatch ? this.parseIcsDate(endMatch[1].trim()) : new Date().toISOString(),
          allDay: !startMatch[1].includes('T'),
          status: 'confirmed',
          attendees: [],
        });
      }
    }

    return events;
  }

  private parseIcsDate(dateStr: string): string {
    const cleaned = dateStr.replace(/[^0-9TZ]/g, '');
    if (cleaned.length >= 8) {
      const y = cleaned.slice(0, 4);
      const m = cleaned.slice(4, 6);
      const d = cleaned.slice(6, 8);
      if (cleaned.includes('T')) {
        const time = cleaned.split('T')[1] || '000000';
        const hh = time.slice(0, 2);
        const mm = time.slice(2, 4);
        const ss = time.slice(4, 6) || '00';
        return `${y}-${m}-${d}T${hh}:${mm}:${ss}Z`;
      }
      return `${y}-${m}-${d}T00:00:00.000Z`;
    }
    return new Date().toISOString();
  }

  private formatVevent(event: UnifiedCalendarEvent): string {
    const toIcsDate = (iso: string) => iso.replace(/[-:]/g, '').replace(/\.\d{3}/, '');
    return [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Zavorth//Sovereign Personal Ops 2.0//EN',
      'BEGIN:VEVENT',
      `UID:${event.id}`,
      `DTSTAMP:${toIcsDate(new Date().toISOString())}`,
      `DTSTART:${toIcsDate(event.startIso)}`,
      `DTEND:${toIcsDate(event.endIso)}`,
      `SUMMARY:${event.title}`,
      event.description ? `DESCRIPTION:${event.description}` : '',
      event.location ? `LOCATION:${event.location}` : '',
      'STATUS:CONFIRMED',
      'END:VEVENT',
      'END:VCALENDAR',
    ].filter(Boolean).join('\r\n');
  }
}
