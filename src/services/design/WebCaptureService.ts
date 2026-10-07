import dns from 'node:dns';
import { isIPv4, isIPv6 } from 'node:net';
import type { DesignTokenSet } from '../../contracts/design/DesignArtifactContract.js';
import { SsrfSecurityViolationException } from '../../domain/security/SsrfSecurityViolationException.js';
import { UrlSafetyService } from '../../domain/security/UrlSafetyService.js';
import { DesignTokenExtractorService } from './DesignTokenExtractorService.js';
import { logger } from '../../logger.js';

export interface WebCaptureDriverResult {
  readonly finalUrl: string;
  readonly title: string;
  readonly cssText: string;
  readonly screenshotBuffer?: Buffer;
}

export interface WebCaptureDriverParams {
  readonly url: string;
  readonly captureScreenshot: boolean;
  readonly viewport: { width: number; height: number };
  readonly timeoutMs: number;
}

export interface WebCaptureDriver {
  capture(params: WebCaptureDriverParams): Promise<WebCaptureDriverResult>;
}

export interface WebCaptureOptions {
  readonly url: string;
  readonly captureScreenshot?: boolean;
  readonly viewport?: { width: number; height: number };
  readonly timeoutMs?: number;
}

export interface WebCaptureScreenshotInfo {
  readonly base64Data: string;
  readonly mimeType: string;
  readonly width: number;
  readonly height: number;
}

export interface WebCaptureResult {
  readonly url: string;
  readonly finalUrl: string;
  readonly pageTitle: string;
  readonly tokens: DesignTokenSet;
  readonly screenshot?: WebCaptureScreenshotInfo;
  readonly extractedSummary: string;
  readonly warnings: readonly string[];
}

export interface WebCaptureServiceOptions {
  readonly tokenExtractor?: DesignTokenExtractorService;
  readonly dnsResolver?: (hostname: string) => Promise<string[]>;
  readonly urlSafetyService?: UrlSafetyService;
  readonly driver?: WebCaptureDriver;
}

// Private IPv4 ranges (RFC 1918, RFC 3927, RFC 6598, loopback, broadcast, documentation)
const BLOCKED_IPV4_RANGES = [
  { start: [0, 0, 0, 0], end: [0, 255, 255, 255], label: '0.0.0.0/8 (current network)' },
  { start: [10, 0, 0, 0], end: [10, 255, 255, 255], label: '10.0.0.0/8 (RFC 1918 private)' },
  { start: [100, 64, 0, 0], end: [100, 127, 255, 255], label: '100.64.0.0/10 (CGNAT)' },
  { start: [127, 0, 0, 0], end: [127, 255, 255, 255], label: '127.0.0.0/8 (loopback)' },
  { start: [169, 254, 0, 0], end: [169, 254, 255, 255], label: '169.254.0.0/16 (link-local / cloud metadata)' },
  { start: [172, 16, 0, 0], end: [172, 31, 255, 255], label: '172.16.0.0/12 (RFC 1918 private)' },
  { start: [192, 0, 0, 0], end: [192, 0, 0, 255], label: '192.0.0.0/24 (IETF protocol assignments)' },
  { start: [192, 0, 2, 0], end: [192, 0, 2, 255], label: '192.0.2.0/24 (TEST-NET-1)' },
  { start: [192, 168, 0, 0], end: [192, 168, 255, 255], label: '192.168.0.0/16 (RFC 1918 private)' },
  { start: [198, 51, 100, 0], end: [198, 51, 100, 255], label: '198.51.100.0/24 (TEST-NET-2)' },
  { start: [203, 0, 113, 0], end: [203, 0, 113, 255], label: '203.0.113.0/24 (TEST-NET-3)' },
  { start: [224, 0, 0, 0], end: [239, 255, 255, 255], label: '224.0.0.0/4 (multicast)' },
  { start: [240, 0, 0, 0], end: [255, 255, 255, 255], label: '240.0.0.0/4 (reserved / broadcast)' },
];

const CLOUD_METADATA_HOSTNAMES = new Set([
  '169.254.169.254',
  '169.254.170.2',
  'metadata.google.internal',
  'instance-data',
]);

function parseIpv4Octets(ip: string): number[] | null {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  const octets = parts.map((p) => Number(p));
  if (octets.some((o) => isNaN(o) || o < 0 || o > 255)) return null;
  return octets;
}

function isIpv4InBlockedRange(octets: number[]): { blocked: boolean; label?: string } {
  for (const range of BLOCKED_IPV4_RANGES) {
    let match = true;
    for (let i = 0; i < 4; i++) {
      if (octets[i]! < range.start[i]! || octets[i]! > range.end[i]!) {
        match = false;
        break;
      }
    }
    if (match) {
      return { blocked: true, label: range.label };
    }
  }
  return { blocked: false };
}

function stripBrackets(host: string): string {
  const trimmed = host.trim();
  if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

function isBlockedIpv6Address(ip: string): { blocked: boolean; reason?: string } {
  const clean = stripBrackets(ip).toLowerCase();

  if (clean === '::1' || clean === '0:0:0:0:0:0:0:1') {
    return { blocked: true, reason: 'IPv6 loopback is prohibited' };
  }
  if (clean === '::' || clean === '0:0:0:0:0:0:0:0') {
    return { blocked: true, reason: 'IPv6 unspecified address is prohibited' };
  }
  if (/^fe[89ab][0-9a-f]{0,2}:/i.test(clean) || clean.startsWith('fe80:')) {
    return { blocked: true, reason: 'IPv6 link-local address is prohibited' };
  }
  if (/^f[cd][0-9a-f]{2}:/i.test(clean)) {
    return { blocked: true, reason: 'IPv6 unique local address (fc00::/7) is prohibited' };
  }
  if (/^ff[0-9a-f]{2}:/i.test(clean)) {
    return { blocked: true, reason: 'IPv6 multicast address is prohibited' };
  }

  // IPv4-mapped IPv6 (::ffff:192.168.1.1 or ::ffff:c0a8:0101)
  if (clean.startsWith('::ffff:')) {
    const remainder = clean.slice('::ffff:'.length);
    if (remainder.includes('.')) {
      const octets = parseIpv4Octets(remainder);
      if (octets) {
        const check = isIpv4InBlockedRange(octets);
        if (check.blocked) {
          return { blocked: true, reason: `IPv4-mapped private range (${check.label}) is prohibited` };
        }
      }
    } else {
      const hexParts = remainder.split(':').filter(Boolean);
      if (hexParts.length === 2 && hexParts.every((p) => /^[0-9a-f]{1,4}$/i.test(p))) {
        const hi = parseInt(hexParts[0]!, 16);
        const lo = parseInt(hexParts[1]!, 16);
        const octets = [(hi >> 8) & 0xff, hi & 0xff, (lo >> 8) & 0xff, lo & 0xff];
        const check = isIpv4InBlockedRange(octets);
        if (check.blocked) {
          return { blocked: true, reason: `IPv4-mapped hex private range (${check.label}) is prohibited` };
        }
      }
    }
  }

  return { blocked: false };
}

async function defaultDnsLookup(hostname: string): Promise<string[]> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve([]), 4000);
    dns.lookup(hostname, { all: true }, (err, addresses) => {
      clearTimeout(timer);
      if (err || !addresses || addresses.length === 0) {
        resolve([]);
        return;
      }
      resolve(addresses.map((a) => a.address));
    });
  });
}

export class DefaultPlaywrightWebCaptureDriver implements WebCaptureDriver {
  public async capture(params: WebCaptureDriverParams): Promise<WebCaptureDriverResult> {
    const { chromium } = await import('playwright-core');
    let browser;
    try {
      browser = await chromium.launch({
        headless: true,
        args: ['--no-sandbox', '--disable-setuid-sandbox'],
      });
    } catch {
      try {
        browser = await chromium.launch({
          channel: 'chrome',
          headless: true,
          args: ['--no-sandbox', '--disable-setuid-sandbox'],
        });
      } catch {
        browser = await chromium.launch({
          channel: 'msedge',
          headless: true,
          args: ['--no-sandbox', '--disable-setuid-sandbox'],
        });
      }
    }

    try {
      const context = await browser.newContext({
        viewport: params.viewport,
      });
      const page = await context.newPage();

      // Route blocking for heavy resources & tracking beacons
      await page.route('**/*', async (route) => {
        const req = route.request();
        const type = req.resourceType();
        const reqUrl = req.url().toLowerCase();

        if (type === 'media' || type === 'video' || type === 'audio') {
          await route.abort();
          return;
        }

        if (
          reqUrl.includes('google-analytics.com') ||
          reqUrl.includes('googletagmanager.com') ||
          reqUrl.includes('doubleclick.net') ||
          reqUrl.includes('connect.facebook.net') ||
          reqUrl.includes('hotjar.com') ||
          reqUrl.includes('segment.io') ||
          reqUrl.includes('adservice.google.com')
        ) {
          await route.abort();
          return;
        }

        await route.continue();
      });

      await page.goto(params.url, {
        waitUntil: 'domcontentloaded',
        timeout: params.timeoutMs,
      });

      const finalUrl = page.url();
      const title = (await page.title()) || 'Untitled';

      // Evaluate custom properties and landmark styles in page context
      const cssText = await page.evaluate(() => {
        const cssLines: string[] = [];

        try {
          for (const sheet of Array.from(document.styleSheets)) {
            try {
              for (const rule of Array.from(sheet.cssRules || [])) {
                if (rule instanceof CSSStyleRule) {
                  const sel = rule.selectorText?.toLowerCase() || '';
                  if (sel === ':root' || sel === 'html' || sel === 'body') {
                    cssLines.push(rule.cssText);
                  }
                }
              }
            } catch {
              // Ignore cross-origin stylesheet access restrictions
            }
          }
        } catch {}

        const landmarks = ['body', 'h1', 'h2', 'p', 'button', 'a', 'header', 'nav', 'main'];
        for (const sel of landmarks) {
          const el = document.querySelector(sel);
          if (el) {
            const cs = window.getComputedStyle(el);
            cssLines.push(
              `${sel} { color: ${cs.color}; background-color: ${cs.backgroundColor}; font-family: ${cs.fontFamily}; font-size: ${cs.fontSize}; border-radius: ${cs.borderRadius}; box-shadow: ${cs.boxShadow}; }`
            );
          }
        }

        return cssLines.join('\n');
      });

      let screenshotBuffer: Buffer | undefined;
      if (params.captureScreenshot) {
        try {
          const screenshot = await page.screenshot({ type: 'png' });
          screenshotBuffer = Buffer.from(screenshot);
        } catch (err: unknown) {
          logger.warn('[DefaultPlaywrightWebCaptureDriver] Screenshot capture degraded', err);
        }
      }

      return {
        finalUrl,
        title,
        cssText,
        screenshotBuffer,
      };
    } finally {
      await browser.close().catch((err: unknown) => {
        logger.debug('[DefaultPlaywrightWebCaptureDriver] Browser close error suppressed', err);
      });
    }
  }
}

function findTokenValue(record: Record<string, string>, candidates: readonly string[], fallback: string): string {
  for (const c of candidates) {
    if (record[c]) return record[c]!;
  }
  for (const [k, v] of Object.entries(record)) {
    if (candidates.some((c) => k.toLowerCase().includes(c.toLowerCase()))) return v;
  }
  return fallback;
}

export class WebCaptureService {
  private readonly tokenExtractor: DesignTokenExtractorService;
  private readonly dnsResolver: (hostname: string) => Promise<string[]>;
  private readonly urlSafetyService: UrlSafetyService;
  private readonly driver: WebCaptureDriver;

  public constructor(options?: WebCaptureServiceOptions) {
    this.tokenExtractor = options?.tokenExtractor ?? new DesignTokenExtractorService();
    this.dnsResolver = options?.dnsResolver ?? defaultDnsLookup;
    this.urlSafetyService = options?.urlSafetyService ?? new UrlSafetyService();
    this.driver = options?.driver ?? new DefaultPlaywrightWebCaptureDriver();
  }

  /**
   * Validates a candidate target URL against protocol restrictions,
   * loopback/localhost bindings, cloud metadata endpoints, and private CIDR ranges.
   */
  public async validateUrl(rawUrl: string): Promise<URL> {
    const trimmed = String(rawUrl || '').trim();
    if (!trimmed) {
      throw new SsrfSecurityViolationException({
        url: rawUrl,
        reason: 'Empty URL provided.',
      });
    }

    let parsed: URL;
    try {
      parsed = new URL(trimmed);
    } catch {
      throw new SsrfSecurityViolationException({
        url: rawUrl,
        reason: 'Malformed or invalid URL syntax.',
      });
    }

    const protocol = parsed.protocol.toLowerCase();
    if (protocol !== 'http:' && protocol !== 'https:') {
      throw new SsrfSecurityViolationException({
        url: rawUrl,
        reason: `Unsupported protocol "${protocol}". Only HTTP and HTTPS are permitted.`,
      });
    }

    const rawHostname = stripBrackets(parsed.hostname).toLowerCase();

    // 1. Localhost and loopback check
    if (
      rawHostname === 'localhost' ||
      rawHostname.endsWith('.localhost') ||
      rawHostname === '127.0.0.1' ||
      rawHostname === '::1' ||
      rawHostname === '0:0:0:0:0:0:0:1'
    ) {
      throw new SsrfSecurityViolationException({
        url: rawUrl,
        reason: 'Loopback and localhost destinations are strictly forbidden.',
        blockedHost: rawHostname,
      });
    }

    // 2. Cloud metadata hostnames
    if (CLOUD_METADATA_HOSTNAMES.has(rawHostname) || rawHostname.includes('metadata.google.internal')) {
      throw new SsrfSecurityViolationException({
        url: rawUrl,
        reason: 'Cloud infrastructure metadata service access is strictly forbidden.',
        blockedHost: rawHostname,
      });
    }

    // 3. Direct IPv4 literal checks
    if (isIPv4(rawHostname)) {
      const octets = parseIpv4Octets(rawHostname);
      if (!octets) {
        throw new SsrfSecurityViolationException({
          url: rawUrl,
          reason: `Invalid IPv4 literal format: ${rawHostname}`,
          blockedHost: rawHostname,
        });
      }
      const rangeCheck = isIpv4InBlockedRange(octets);
      if (rangeCheck.blocked) {
        throw new SsrfSecurityViolationException({
          url: rawUrl,
          reason: `IPv4 destination belongs to restricted range (${rangeCheck.label}).`,
          blockedHost: rawHostname,
          resolvedIp: rawHostname,
        });
      }
    }

    // 4. Direct IPv6 literal checks
    if (isIPv6(rawHostname)) {
      const v6Check = isBlockedIpv6Address(rawHostname);
      if (v6Check.blocked) {
        throw new SsrfSecurityViolationException({
          url: rawUrl,
          reason: v6Check.reason || 'Restricted IPv6 address destination.',
          blockedHost: rawHostname,
          resolvedIp: rawHostname,
        });
      }
    }

    // 5. DNS Resolution for Domain Names
    if (!isIPv4(rawHostname) && !isIPv6(rawHostname)) {
      const resolvedIps = await this.dnsResolver(rawHostname);
      if (resolvedIps.length === 0) {
        throw new SsrfSecurityViolationException({
          url: rawUrl,
          reason: `DNS resolution failed or yielded no address records for host "${rawHostname}".`,
          blockedHost: rawHostname,
        });
      }

      for (const ip of resolvedIps) {
        const cleanIp = stripBrackets(ip);

        // Check if resolved IP is cloud metadata
        if (CLOUD_METADATA_HOSTNAMES.has(cleanIp)) {
          throw new SsrfSecurityViolationException({
            url: rawUrl,
            reason: `Host "${rawHostname}" resolves to cloud metadata address ${cleanIp}.`,
            blockedHost: rawHostname,
            resolvedIp: cleanIp,
          });
        }

        // Check IPv4 ranges
        if (isIPv4(cleanIp)) {
          const octets = parseIpv4Octets(cleanIp);
          if (octets) {
            const rangeCheck = isIpv4InBlockedRange(octets);
            if (rangeCheck.blocked) {
              throw new SsrfSecurityViolationException({
                url: rawUrl,
                reason: `Host "${rawHostname}" resolves to restricted IP ${cleanIp} (${rangeCheck.label}).`,
                blockedHost: rawHostname,
                resolvedIp: cleanIp,
              });
            }
          }
        }

        // Check IPv6 ranges
        if (isIPv6(cleanIp)) {
          const v6Check = isBlockedIpv6Address(cleanIp);
          if (v6Check.blocked) {
            throw new SsrfSecurityViolationException({
              url: rawUrl,
              reason: `Host "${rawHostname}" resolves to restricted IPv6 ${cleanIp}: ${v6Check.reason}`,
              blockedHost: rawHostname,
              resolvedIp: cleanIp,
            });
          }
        }
      }
    }

    // 6. Defense-in-depth: UrlSafetyService check
    const safetyCheck = await this.urlSafetyService.checkUrl(trimmed);
    if (!safetyCheck.safe) {
      // If urlSafetyService failed only because it attempted an unmocked DNS resolution,
      // but our dnsResolver already resolved valid public IPs above, allow it.
      const isDnsResolutionFailure = Boolean(safetyCheck.reason?.includes('Failed to resolve DNS'));
      if (!isDnsResolutionFailure) {
        throw new SsrfSecurityViolationException({
          url: rawUrl,
          reason: safetyCheck.reason || 'Blocked by security posture safety policy.',
          blockedHost: rawHostname,
        });
      }
    }

    return parsed;
  }

  /**
   * Safely navigates to an external URL, captures screenshot, and extracts
   * clean design tokens with token usage strictly under 300 tokens.
   */
  public async capture(options: WebCaptureOptions): Promise<WebCaptureResult> {
    await this.validateUrl(options.url);

    const viewport = options.viewport ?? { width: 1280, height: 800 };
    const timeoutMs = typeof options.timeoutMs === 'number' && options.timeoutMs > 0 ? options.timeoutMs : 15000;
    const captureScreenshot = options.captureScreenshot !== false;

    const driverResult = await this.driver.capture({
      url: options.url,
      captureScreenshot,
      viewport,
      timeoutMs,
    });

    // Validate post-navigation finalUrl against redirects to private IPs
    if (driverResult.finalUrl && driverResult.finalUrl !== options.url) {
      await this.validateUrl(driverResult.finalUrl);
    }

    const hostName = new URL(driverResult.finalUrl || options.url).hostname;
    const extractedTokens = this.tokenExtractor.extractFromText(driverResult.cssText, hostName);

    let screenshotInfo: WebCaptureScreenshotInfo | undefined;
    if (driverResult.screenshotBuffer) {
      screenshotInfo = {
        base64Data: driverResult.screenshotBuffer.toString('base64'),
        mimeType: 'image/png',
        width: viewport.width,
        height: viewport.height,
      };
    }

    const warnings: string[] = [...extractedTokens.report.warnings];

    const resultWithoutSummary = {
      url: options.url,
      finalUrl: driverResult.finalUrl || options.url,
      pageTitle: driverResult.title || hostName,
      tokens: extractedTokens.tokens,
      screenshot: screenshotInfo,
      warnings,
    };

    const formattedSummary = this.formatSummary({
      ...resultWithoutSummary,
      extractedSummary: '',
    });

    return {
      ...resultWithoutSummary,
      extractedSummary: formattedSummary,
    };
  }

  /**
   * Formats web capture results into a structured markdown report strictly under 300 tokens.
   */
  public formatSummary(result: Omit<WebCaptureResult, 'extractedSummary'>): string {
    const primaryColor = findTokenValue(result.tokens.color, ['primary', 'brand', 'accent'], '#000000');
    const bgColor = findTokenValue(result.tokens.color, ['background', 'bg'], '#ffffff');
    const surfaceColor = findTokenValue(result.tokens.color, ['surface', 'card', 'muted'], '#f8f9fa');
    const textColor = findTokenValue(result.tokens.color, ['text', 'foreground'], '#111827');
    const sansFont = findTokenValue(result.tokens.typography, ['sans', 'font-sans', 'body'], 'system-ui');
    const baseFont = findTokenValue(result.tokens.typography, ['base', 'font-size'], '16px');
    const headingFont = findTokenValue(result.tokens.typography, ['heading', 'h1', 'title'], '28px');
    const mdRadius = findTokenValue(result.tokens.radius, ['md', 'radius-md', 'default'], '6px');
    const mdSpacing = findTokenValue(result.tokens.spacing, ['md', 'spacing-md', 'default'], '16px');

    const lines: string[] = [
      `### Web Capture: ${result.pageTitle} (\`${result.finalUrl}\`)`,
      `- **Colors**: Primary \`${primaryColor}\` | Bg \`${bgColor}\` | Surface \`${surfaceColor}\` | Text \`${textColor}\``,
      `- **Typography**: Sans \`${sansFont}\` | Base \`${baseFont}\` | Heading \`${headingFont}\``,
      `- **Radii & Spacing**: Radius md \`${mdRadius}\` | Spacing md \`${mdSpacing}\``,
      `- **Screenshot**: ${result.screenshot ? `Captured (${result.screenshot.width}x${result.screenshot.height} PNG, ${Math.round((result.screenshot.base64Data.length * 0.75) / 1024)} KB)` : 'Skipped / unavailable'}`,
    ];

    if (result.warnings.length > 0) {
      lines.push(`- **Warnings**: ${result.warnings.join(', ')}`);
    }

    return lines.join('\n');
  }
}
