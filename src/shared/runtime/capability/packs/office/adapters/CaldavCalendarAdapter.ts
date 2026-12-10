export interface CalDavConfig {
  readonly endpointUrl: string;
  readonly username: string;
  readonly password: string;
  readonly calendarPath?: string;
}

export interface CalDavEventItem {
  readonly uid: string;
  readonly summary: string;
  readonly startsAt: string;
  readonly endsAt: string;
  readonly location?: string;
}

export type CalDavFetchPort = typeof fetch;

/**
 * Provider-agnostic CalDAV adapter (Nextcloud, Radicale, Fastmail, Apple, etc.)
 * using standard WebDAV/REPORT HTTP methods without proprietary SDK lock-in.
 */
export class CalDavCalendarAdapter {
  readonly #config: CalDavConfig;
  readonly #fetchFn: CalDavFetchPort;

  constructor(config: CalDavConfig, fetchFn: CalDavFetchPort = fetch) {
    this.#config = config;
    this.#fetchFn = fetchFn;
  }

  public buildBasicAuthHeader(): string {
    const token = Buffer.from(`${this.#config.username}:${this.#config.password}`, 'utf8').toString('base64');
    return `Basic ${token}`;
  }

  public async listEvents(fromIso: string, toIso: string): Promise<{
    readonly ok: boolean;
    readonly status: number;
    readonly rawXml: string;
  }> {
    const targetUrl = this.#config.calendarPath
      ? new URL(this.#config.calendarPath, this.#config.endpointUrl).toString()
      : this.#config.endpointUrl;
    const body = `<?xml version="1.0" encoding="utf-8"?>
<c:calendar-query xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav">
  <d:prop><d:getetag/><c:calendar-data/></d:prop>
  <c:filter>
    <c:comp-filter name="VCALENDAR">
      <c:comp-filter name="VEVENT">
        <c:time-range start="${fromIso.replace(/[-:]/g, '')}" end="${toIso.replace(/[-:]/g, '')}"/>
      </c:comp-filter>
    </c:comp-filter>
  </c:filter>
</c:calendar-query>`;
    const res = await this.#fetchFn(targetUrl, {
      method: 'REPORT',
      headers: {
        Authorization: this.buildBasicAuthHeader(),
        Depth: '1',
        'Content-Type': 'application/xml; charset=utf-8',
      },
      body,
    });
    const rawXml = await res.text();
    return { ok: res.ok, status: res.status, rawXml };
  }
}
