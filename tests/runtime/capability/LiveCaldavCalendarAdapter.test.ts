import http from 'node:http';
import {
  LiveCaldavCalendarAdapter,
} from '../../../src/shared/runtime/capability/packs/office/adapters/LiveCaldavCalendarAdapter.js';
import { RFC5545Engine } from '../../../src/shared/runtime/capability/packs/office/adapters/RFC5545Engine';;
import type { UnifiedCalendarEvent } from '../../../src/shared/runtime/capability/packs/office/UniversalCalendarContract.js';

describe('LiveCaldavCalendarAdapter & RFC5545Engine (Production Grade F16.2)', () => {
  describe('RFC5545Engine Unit Tests', () => {
    it('escapes and unescapes special characters according to RFC 5545', () => {
      const original = 'Line 1\nLine 2, with comma; and semicolon \\ backslash';
      const escaped = RFC5545Engine.escapeText(original);
      expect(escaped).toContain('\\n');
      expect(escaped).toContain('\\,');
      expect(escaped).toContain('\\;');
      expect(escaped).toContain('\\\\');

      const unescaped = RFC5545Engine.unescapeText(escaped);
      expect(unescaped).toBe(original);
    });

    it('parses compact and ISO date-times into canonical UTC ISO 8601', () => {
      const dateOnly = RFC5545Engine.parseIcsDateTime('20260915');
      expect(dateOnly.allDay).toBe(true);
      expect(dateOnly.iso).toBe('2026-09-15T00:00:00.000Z');

      const utcDateTime = RFC5545Engine.parseIcsDateTime('20260915T143000Z');
      expect(utcDateTime.allDay).toBe(false);
      expect(utcDateTime.iso).toBe('2026-09-15T14:30:00.000Z');
    });

    it('parses full VCALENDAR with RRULE and attendees', () => {
      const rawIcs = [
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        'PRODID:-//Zavorth//Calendar//EN',
        'BEGIN:VEVENT',
        'UID:evt-weekly-standup-001',
        'SUMMARY:Weekly Engineering Standup',
        'DESCRIPTION:Sprint sync with tech lead\\, architect\\, and agents',
        'LOCATION:Virtual Room 1',
        'DTSTART:20260915T090000Z',
        'DTEND:20260915T100000Z',
        'RRULE:FREQ=WEEKLY;INTERVAL=1;COUNT=10;BYDAY=MO,WE,FR',
        'ATTENDEE;CN="Tech Lead";PARTSTAT=ACCEPTED:mailto:lead@zavorth.internal',
        'ATTENDEE;CN="Operator";PARTSTAT=TENTATIVE:mailto:operator@zavorth.internal',
        'STATUS:CONFIRMED',
        'END:VEVENT',
        'END:VCALENDAR',
      ].join('\r\n');

      const events = RFC5545Engine.parse(rawIcs);
      expect(events.length).toBe(1);

      const evt = events[0];
      expect(evt.id).toBe('evt-weekly-standup-001');
      expect(evt.title).toBe('Weekly Engineering Standup');
      expect(evt.description).toBe('Sprint sync with tech lead, architect, and agents');
      expect(evt.location).toBe('Virtual Room 1');
      expect(evt.startIso).toBe('2026-09-15T09:00:00.000Z');
      expect(evt.endIso).toBe('2026-09-15T10:00:00.000Z');
      expect(evt.recurrenceRule).toBe('FREQ=WEEKLY;INTERVAL=1;COUNT=10;BYDAY=MO,WE,FR');
      expect(evt.attendees.length).toBe(2);
      expect(evt.attendees[0].name).toBe('Tech Lead');
      expect(evt.attendees[0].status).toBe('accepted');
      expect(evt.attendees[1].name).toBe('Operator');
      expect(evt.attendees[1].status).toBe('tentative');
    });

    it('generates valid RFC 5545 VCALENDAR payload', () => {
      const sample: UnifiedCalendarEvent = {
        id: 'cal-gen-test-01',
        calendarId: 'primary',
        title: 'Strategy Session',
        description: 'Review Q4 roadmap',
        location: 'HQ Room B',
        startIso: '2026-09-20T15:00:00.000Z',
        endIso: '2026-09-20T16:00:00.000Z',
        allDay: false,
        status: 'confirmed',
        recurrenceRule: 'FREQ=MONTHLY;COUNT=6',
        attendees: [{ name: 'CEO', email: 'ceo@zavorth.internal', status: 'accepted' }],
      };

      const generated = RFC5545Engine.generate(sample);
      expect(generated).toContain('BEGIN:VCALENDAR');
      expect(generated).toContain('BEGIN:VEVENT');
      expect(generated).toContain('UID:cal-gen-test-01');
      expect(generated).toContain('SUMMARY:Strategy Session');
      expect(generated).toContain('RRULE:FREQ=MONTHLY;COUNT=6');
      expect(generated).toContain('ATTENDEE;CN="CEO";PARTSTAT=ACCEPTED:mailto:ceo@zavorth.internal');
      expect(generated).toContain('END:VEVENT');
      expect(generated).toContain('END:VCALENDAR');
    });
  });

  describe('Loopback Scripted HTTP CalDAV Server Tests', () => {
    let server: http.Server;
    let serverUrl: string;

    beforeAll(async () => {
      await new Promise<void>((resolve) => {
        server = http.createServer((req, res) => {
          const method = req.method;

          if (method === 'PROPFIND') {
            res.writeHead(207, { 'Content-Type': 'application/xml; charset=utf-8' });
            res.end(`<?xml version="1.0" encoding="utf-8" ?>
<D:multistatus xmlns:D="DAV:" xmlns:C="urn:ietf:params:xml:ns:caldav">
  <D:response>
    <D:href>/dav/calendars/operator/primary/</D:href>
    <D:propstat>
      <D:prop>
        <D:displayname>Primary Calendar</D:displayname>
        <D:resourcetype>
          <D:collection />
          <C:calendar />
        </D:resourcetype>
        <C:calendar-home-set>
          <D:href>/dav/calendars/operator/</D:href>
        </C:calendar-home-set>
      </D:prop>
      <D:status>HTTP/1.1 200 OK</D:status>
    </D:propstat>
  </D:response>
</D:multistatus>`);
            return;
          }

          if (method === 'REPORT') {
            res.writeHead(207, { 'Content-Type': 'application/xml; charset=utf-8' });
            const sampleIcs = [
              'BEGIN:VCALENDAR',
              'VERSION:2.0',
              'PRODID:-//Zavorth//EN',
              'BEGIN:VEVENT',
              'UID:evt-server-report-01',
              'SUMMARY:Board Review',
              'DTSTART:20260918T100000Z',
              'DTEND:20260918T110000Z',
              'STATUS:CONFIRMED',
              'END:VEVENT',
              'END:VCALENDAR',
            ].join('\r\n');

            res.end(`<?xml version="1.0" encoding="utf-8" ?>
<D:multistatus xmlns:D="DAV:" xmlns:C="urn:ietf:params:xml:ns:caldav">
  <D:response>
    <D:href>/dav/calendars/operator/primary/evt-server-report-01.ics</D:href>
    <D:propstat>
      <D:prop>
        <D:getetag>"etag-initial-123"</D:getetag>
        <C:calendar-data>${sampleIcs}</C:calendar-data>
      </D:prop>
      <D:status>HTTP/1.1 200 OK</D:status>
    </D:propstat>
  </D:response>
</D:multistatus>`);
            return;
          }

          if (method === 'PUT') {
            res.writeHead(201, {
              'Content-Type': 'text/plain',
              ETag: '"etag-updated-456"',
            });
            res.end('Created');
            return;
          }

          if (method === 'DELETE') {
            res.writeHead(204);
            res.end();
            return;
          }

          res.writeHead(404);
          res.end();
        });

        server.listen(0, '127.0.0.1', () => {
          const addr = server.address() as { port: number };
          serverUrl = `http://127.0.0.1:${addr.port}/dav/calendars/operator/primary/`;
          resolve();
        });
      });
    });

    afterAll(async () => {
      await new Promise<void>((r) => server.close(() => r()));
    });

    it('performs live testConnection() against loopback CalDAV server', async () => {
      const adapter = new LiveCaldavCalendarAdapter({
        caldavUrl: serverUrl,
        username: 'operator',
        password: 'secretpassword',
      });

      const result = await adapter.testConnection();
      expect(result.ok).toBe(true);
      expect(result.calendarCount).toBeGreaterThanOrEqual(1);
      expect(result.homeSetUrl).toContain('/dav/calendars/operator/');
      expect(result.latencyMs).toBeGreaterThanOrEqual(0);
    });

    it('queries events via REPORT and parses server iCalendar response', async () => {
      const adapter = new LiveCaldavCalendarAdapter({
        caldavUrl: serverUrl,
        username: 'operator',
        password: 'secretpassword',
      });

      const events = await adapter.listEvents({
        from: new Date('2026-09-18T00:00:00.000Z'),
        to: new Date('2026-09-18T23:59:59.000Z'),
      });

      expect(events.length).toBe(1);
      expect(events[0].id).toBe('evt-server-report-01');
      expect(events[0].title).toBe('Board Review');
      expect(events[0].status).toBe('confirmed');
    });

    it('creates, updates, and deletes events with ETag concurrency headers', async () => {
      const adapter = new LiveCaldavCalendarAdapter({
        caldavUrl: serverUrl,
        username: 'operator',
        password: 'secretpassword',
      });

      const created = await adapter.createEvent({
        title: 'Quarterly Planning',
        startIso: '2026-09-22T14:00:00.000Z',
        endIso: '2026-09-22T15:30:00.000Z',
        location: 'Room 404',
      });

      expect(created.id).toBeDefined();
      expect(created.title).toBe('Quarterly Planning');

      const updated = await adapter.updateEvent(created.id, {
        title: 'Quarterly Planning (Extended)',
        location: 'Room 500',
      });

      expect(updated.title).toBe('Quarterly Planning (Extended)');
      expect(updated.location).toBe('Room 500');

      const deleted = await adapter.deleteEvent(created.id);
      expect(deleted).toBe(true);
    });
  });
});
