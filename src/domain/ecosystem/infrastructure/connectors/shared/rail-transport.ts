import * as fs from 'node:fs';
import * as https from 'node:https';

/**
 * Shared wire transport for payment rails.
 *
 * One place owns how bytes reach a rail: mTLS agent construction from
 * configured certificate material, bounded timeouts, and typed errors that
 * keep rail HTTP status/body available to callers. Protocol bodies (OAuth
 * forms, ISO 20022 XML, signed payloads) stay with each rail client.
 */

export interface RailTransportOptions {
  /** PEM content or filesystem path to the client certificate. */
  readonly certificate?: string;
  /** PEM content or filesystem path to the client private key. */
  readonly privateKey?: string;
  readonly passphrase?: string;
  readonly timeoutMs?: number;
}

export class RailRequestError extends Error {
  readonly code = 'RAIL_REQUEST_FAILED';

  constructor(
    message: string,
    readonly status?: number,
    readonly responseBody?: string,
  ) {
    super(message);
    this.name = 'RailRequestError';
  }
}

const DEFAULT_TIMEOUT_MS = 10000;

function readMaterial(value: string | undefined): Buffer | undefined {
  if (!value) {
    return undefined;
  }
  if (value.includes('-----BEGIN')) {
    return Buffer.from(value, 'utf8');
  }
  if (fs.existsSync(value)) {
    return fs.readFileSync(value);
  }
  return Buffer.from(value, 'utf8');
}

/** HTTPS agent presenting the configured client certificate, when provided. */
export function buildRailAgent(options: RailTransportOptions): https.Agent | undefined {
  const cert = readMaterial(options.certificate);
  const key = readMaterial(options.privateKey);
  if (!cert || !key) {
    return undefined;
  }
  return new https.Agent({
    cert,
    key,
    passphrase: options.passphrase,
    keepAlive: true,
  });
}

export interface RailResponse {
  readonly status: number;
  readonly text: string;
}

async function performRequest(
  url: string,
  init: RequestInit,
  options: RailTransportOptions,
): Promise<RailResponse> {
  const agent = url.startsWith('https://') ? buildRailAgent(options) : undefined;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      // node fetch ignores unknown options; the agent rides on the undici
      // dispatcher slot of the runtime fetch implementation.
      ...(agent ? ({ dispatcher: agent } as unknown as Record<string, unknown>) : {}),
      signal: AbortSignal.timeout(timeoutMs),
    } as RequestInit);
  } catch (error) {
    throw new RailRequestError(
      `Rail request to ${url} failed: ${error instanceof Error ? error.message : String(error)}`,
    );
  }

  const text = await response.text();
  if (!response.ok) {
    throw new RailRequestError(
      `Rail request to ${url} failed with status ${response.status}`,
      response.status,
      text.slice(0, 2000),
    );
  }
  return { status: response.status, text };
}

export async function railPostJson(
  url: string,
  body: unknown,
  headers: Record<string, string>,
  options: RailTransportOptions = {},
): Promise<Record<string, any>> {
  const response = await performRequest(
    url,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
    },
    options,
  );
  return parseJsonObject(response.text, url);
}

export async function railGetJson(
  url: string,
  headers: Record<string, string>,
  options: RailTransportOptions = {},
): Promise<Record<string, any>> {
  const response = await performRequest(url, { method: 'GET', headers }, options);
  return parseJsonObject(response.text, url);
}

export async function railPostForm(
  url: string,
  form: Record<string, string>,
  headers: Record<string, string>,
  options: RailTransportOptions = {},
): Promise<Record<string, any>> {
  const response = await performRequest(
    url,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', ...headers },
      body: new URLSearchParams(form).toString(),
    },
    options,
  );
  return parseJsonObject(response.text, url);
}

export async function railPostXml(
  url: string,
  xml: string,
  headers: Record<string, string>,
  options: RailTransportOptions = {},
): Promise<string> {
  const response = await performRequest(
    url,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/xml', ...headers },
      body: xml,
    },
    options,
  );
  return response.text;
}

export async function railGetText(
  url: string,
  headers: Record<string, string>,
  options: RailTransportOptions = {},
): Promise<RailResponse> {
  return performRequest(url, { method: 'GET', headers }, options);
}

/** CRC16-CCITT (poly 0x1021, init 0xFFFF) as 4 uppercase hex chars — EMVCo QR checksum. */
export function crc16Ccitt(input: string): string {
  let crc = 0xffff;
  for (let i = 0; i < input.length; i += 1) {
    crc ^= input.charCodeAt(i) << 8;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

/** One EMVCo TLV field: 2-digit id + 2-digit length + value. */
export function emvField(id: string, value: string): string {
  return `${id}${String(value.length).padStart(2, '0')}${value}`;
}

/** Append the EMVCo CRC field (63) computed over the payload plus "6304". */
export function withEmvCrc(payloadWithoutCrc: string): string {
  return `${payloadWithoutCrc}6304${crc16Ccitt(`${payloadWithoutCrc}6304`)}`;
}

function parseJsonObject(text: string, url: string): Record<string, any> {
  try {
    const parsed = JSON.parse(text) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, any>;
    }
    throw new Error('response is not a JSON object');
  } catch (error) {
    throw new RailRequestError(
      `Rail response from ${url} is not valid JSON: ${error instanceof Error ? error.message : String(error)}`,
      undefined,
      text.slice(0, 2000),
    );
  }
}
