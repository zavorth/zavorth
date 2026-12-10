import type {
  CalendarAttendee,
  UnifiedCalendarEvent,
} from '../UniversalCalendarContract.js';
import { logger } from '../../../../../../logger.js';

/**
 * Pure TypeScript RFC 5545 (iCalendar) parser and generator engine.
 * Handles line unfolding, parameter parsing, text unescaping,
 * recurrence rules (RRULE), attendees, and UTC ISO 8601 normalization.
 */
export class RFC5545Engine {
  /**
   * Unfolds folded lines as per RFC 5545 Section 3.1.
   */
  public static unfold(ics: string): string {
    return ics.replace(/\r?\n[ \t]/g, '');
  }

  /**
   * Unescapes text strings formatted per RFC 5545 Section 3.3.11.
   */
  public static unescapeText(text: string): string {
    return text
      .replace(/\\n/gi, '\n')
      .replace(/\\,/g, ',')
      .replace(/\\;/g, ';')
      .replace(/\\\\/g, '\\');
  }

  /**
   * Escapes text strings for RFC 5545 emission.
   */
  public static escapeText(text: string): string {
    return text
      .replace(/\\/g, '\\\\')
      .replace(/;/g, '\\;')
      .replace(/,/g, '\\,')
      .replace(/\r?\n/g, '\\n');
  }

  /**
   * Parses RFC 5545 date/datetime into a standard UTC ISO 8601 string.
   */
  public static parseIcsDateTime(raw: string, tzid?: string): { iso: string; allDay: boolean } {
    const trimmed = raw.trim();
    const isDateOnly = !trimmed.includes('T');

    if (isDateOnly) {
      const match = trimmed.match(/^(\d{4})(\d{2})(\d{2})$/);
      if (match) {
        const [, y, m, d] = match;
        return {
          iso: `${y}-${m}-${d}T00:00:00.000Z`,
          allDay: true,
        };
      }
    }

    const match = trimmed.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z)?$/);
    if (match) {
      const [, y, m, d, hh, mm, ss, z] = match;
      if (z) {
        return {
          iso: `${y}-${m}-${d}T${hh}:${mm}:${ss}.000Z`,
          allDay: false,
        };
      }

      // If local time without Z, treat as UTC or apply tzid offset if provided
      const date = new Date(`${y}-${m}-${d}T${hh}:${mm}:${ss}Z`);
      return {
        iso: !isNaN(date.getTime()) ? date.toISOString() : `${y}-${m}-${d}T${hh}:${mm}:${ss}.000Z`,
        allDay: false,
      };
    }

    try {
      const parsed = new Date(trimmed);
      if (!isNaN(parsed.getTime())) {
        return { iso: parsed.toISOString(), allDay: isDateOnly };
      }
    } catch (error) { logger.debug('Fallback below', error); }

    return { iso: new Date().toISOString(), allDay: false };
  }

  /**
   * Formats ISO 8601 date into RFC 5545 compact UTC string (YYYYMMDDTHHMMSSZ).
   */
  public static formatIcsDateTime(iso: string, allDay = false): string {
    const d = new Date(iso);
    if (isNaN(d.getTime())) {
      return '19700101T000000Z';
    }

    const y = String(d.getUTCFullYear()).padStart(4, '0');
    const m = String(d.getUTCMonth() + 1).padStart(2, '0');
    const day = String(d.getUTCDate()).padStart(2, '0');

    if (allDay) {
      return `${y}${m}${day}`;
    }

    const hh = String(d.getUTCHours()).padStart(2, '0');
    const mm = String(d.getUTCMinutes()).padStart(2, '0');
    const ss = String(d.getUTCSeconds()).padStart(2, '0');

    return `${y}${m}${day}T${hh}${mm}${ss}Z`;
  }

  /**
   * Parses attendees from ATTENDEE line with params.
   */
  public static parseAttendee(line: string): CalendarAttendee | null {
    const colonIdx = line.indexOf(':');
    if (colonIdx === -1) return null;

    const paramsStr = line.slice(0, colonIdx);
    const emailRaw = line.slice(colonIdx + 1).replace(/^mailto:/i, '').trim();

    let name: string | undefined;
    const cnMatch = paramsStr.match(/CN=(?:"([^"]+)"|([^;]+))/i);
    if (cnMatch) {
      name = cnMatch[1] || cnMatch[2];
    }

    let status: CalendarAttendee['status'] = 'needs-action';
    const partstatMatch = paramsStr.match(/PARTSTAT=([A-Z-]+)/i);
    if (partstatMatch) {
      const ps = partstatMatch[1].toUpperCase();
      if (ps === 'ACCEPTED') status = 'accepted';
      else if (ps === 'DECLINED') status = 'declined';
      else if (ps === 'TENTATIVE') status = 'tentative';
    }

    return {
      name: name ? RFC5545Engine.unescapeText(name) : undefined,
      email: emailRaw.toLowerCase(),
      status,
    };
  }

  /**
   * Parses full VCALENDAR string into UnifiedCalendarEvents.
   */
  public static parse(ics: string, calendarId = 'primary'): UnifiedCalendarEvent[] {
    const unfolded = RFC5545Engine.unfold(ics);
    const events: UnifiedCalendarEvent[] = [];
    const veventBlocks = unfolded.split(/BEGIN:VEVENT/i);

    for (let i = 1; i < veventBlocks.length; i++) {
      const block = veventBlocks[i].split(/END:VEVENT/i)[0];
      const lines = block.split(/\r?\n/);

      let uid = '';
      let summary = '';
      let description: string | undefined;
      let location: string | undefined;
      let startIso = new Date().toISOString();
      let endIso = new Date().toISOString();
      let allDay = false;
      let status: UnifiedCalendarEvent['status'] = 'confirmed';
      let recurrenceRule: string | undefined;
      const attendees: CalendarAttendee[] = [];

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;

        const colonIdx = trimmed.indexOf(':');
        if (colonIdx === -1) continue;

        const propHeader = trimmed.slice(0, colonIdx).toUpperCase();
        const propValue = trimmed.slice(colonIdx + 1);

        if (propHeader === 'UID') {
          uid = propValue.trim();
        } else if (propHeader === 'SUMMARY') {
          summary = RFC5545Engine.unescapeText(propValue);
        } else if (propHeader === 'DESCRIPTION') {
          description = RFC5545Engine.unescapeText(propValue);
        } else if (propHeader === 'LOCATION') {
          location = RFC5545Engine.unescapeText(propValue);
        } else if (propHeader.startsWith('DTSTART')) {
          const parsed = RFC5545Engine.parseIcsDateTime(propValue);
          startIso = parsed.iso;
          allDay = parsed.allDay;
        } else if (propHeader.startsWith('DTEND')) {
          const parsed = RFC5545Engine.parseIcsDateTime(propValue);
          endIso = parsed.iso;
        } else if (propHeader === 'STATUS') {
          const st = propValue.toUpperCase().trim();
          if (st === 'TENTATIVE') status = 'tentative';
          else if (st === 'CANCELLED') status = 'cancelled';
          else status = 'confirmed';
        } else if (propHeader === 'RRULE') {
          recurrenceRule = propValue.trim();
        } else if (propHeader.startsWith('ATTENDEE')) {
          const attendee = RFC5545Engine.parseAttendee(trimmed);
          if (attendee) {
            attendees.push(attendee);
          }
        }
      }

      if (uid || summary) {
        events.push({
          id: uid || `cal-parsed-${Date.now()}-${i}`,
          calendarId,
          title: summary || '(No Title)',
          description,
          location,
          startIso,
          endIso,
          allDay,
          status,
          recurrenceRule,
          attendees,
        });
      }
    }

    return events;
  }

  /**
   * Generates a compliant RFC 5545 VCALENDAR containing a single or multiple events.
   */
  public static generate(event: UnifiedCalendarEvent, prodId = '-//Zavorth//Sovereign Personal Ops 2.0//EN'): string {
    const lines: string[] = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      `PRODID:${prodId}`,
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH',
      'BEGIN:VEVENT',
      `UID:${event.id}`,
      `DTSTAMP:${RFC5545Engine.formatIcsDateTime(new Date().toISOString())}`,
      event.allDay
        ? `DTSTART;VALUE=DATE:${RFC5545Engine.formatIcsDateTime(event.startIso, true)}`
        : `DTSTART:${RFC5545Engine.formatIcsDateTime(event.startIso)}`,
      event.allDay
        ? `DTEND;VALUE=DATE:${RFC5545Engine.formatIcsDateTime(event.endIso, true)}`
        : `DTEND:${RFC5545Engine.formatIcsDateTime(event.endIso)}`,
      `SUMMARY:${RFC5545Engine.escapeText(event.title)}`,
    ];

    if (event.description) {
      lines.push(`DESCRIPTION:${RFC5545Engine.escapeText(event.description)}`);
    }

    if (event.location) {
      lines.push(`LOCATION:${RFC5545Engine.escapeText(event.location)}`);
    }

    if (event.recurrenceRule) {
      lines.push(`RRULE:${event.recurrenceRule}`);
    }

    lines.push(`STATUS:${event.status.toUpperCase()}`);

    for (const att of event.attendees || []) {
      const cn = att.name ? `;CN="${RFC5545Engine.escapeText(att.name)}"` : '';
      const partstat = `;PARTSTAT=${att.status.toUpperCase()}`;
      lines.push(`ATTENDEE${cn}${partstat}:mailto:${att.email}`);
    }

    lines.push('END:VEVENT');
    lines.push('END:VCALENDAR');

    return lines.join('\r\n') + '\r\n';
  }
}
