import {
  WebCaptureService,
  type WebCaptureDriver,
  type WebCaptureDriverParams,
  type WebCaptureDriverResult,
} from '../../../../src/domain/surface/design/WebCaptureService.js';
import { SsrfSecurityViolationException } from '../../../../src/domain/security/SsrfSecurityViolationException.js';

describe('WebCaptureService (Anti-SSRF Web Design Token Harvester)', () => {
  // Mock mock driver for hermetic sub-second execution
  const createMockDriver = (overrides?: Partial<WebCaptureDriverResult>): WebCaptureDriver => {
    return {
      capture: async (params: WebCaptureDriverParams): Promise<WebCaptureDriverResult> => {
        return {
          finalUrl: params.url,
          title: 'Acme SaaS Design System',
          cssText: `
            :root {
              --primary: #10b981;
              --background: #0f172a;
              --surface: #1e293b;
              --text: #f8fafc;
              --font-sans: Inter, system-ui, sans-serif;
              --radius-md: 8px;
              --spacing-md: 16px;
            }
            body {
              color: #f8fafc;
              background-color: #0f172a;
              font-family: Inter, system-ui, sans-serif;
            }
            button {
              border-radius: 8px;
            }
          `,
          screenshotBuffer: params.captureScreenshot ? Buffer.from('mock-png-buffer-bytes') : undefined,
          ...overrides,
        };
      },
    };
  };

  const createService = (options?: {
    driver?: WebCaptureDriver;
    dnsResolver?: (hostname: string) => Promise<string[]>;
  }) => {
    return new WebCaptureService({
      driver: options?.driver ?? createMockDriver(),
      dnsResolver: options?.dnsResolver ?? (async (h: string) => {
        if (h === 'evil-loopback.internal') return ['127.0.0.1'];
        if (h === 'metadata-spoof.attacker.com') return ['169.254.169.254'];
        if (h === 'private-corp.lan') return ['192.168.1.50'];
        if (h === 'nonexistent-bogus-domain-404.xyz') return [];
        return ['93.184.216.34']; // example.com public IP
      }),
    });
  };

  describe('Anti-SSRF Validation & Security Guard', () => {
    it('rejects empty and malformed URLs', async () => {
      const service = createService();

      await expect(service.validateUrl('')).rejects.toThrow(SsrfSecurityViolationException);
      await expect(service.validateUrl('not-a-valid-url')).rejects.toThrow(SsrfSecurityViolationException);
    });

    it('rejects non-HTTP protocols (file, ftp, javascript, data)', async () => {
      const service = createService();

      await expect(service.validateUrl('file:///etc/passwd')).rejects.toThrow(SsrfSecurityViolationException);
      await expect(service.validateUrl('ftp://ftp.example.com/file.txt')).rejects.toThrow(SsrfSecurityViolationException);
      await expect(service.validateUrl('javascript:alert(1)')).rejects.toThrow(SsrfSecurityViolationException);
      await expect(service.validateUrl('data:text/html,<h1>Hello</h1>')).rejects.toThrow(SsrfSecurityViolationException);
    });

    it('strictly blocks localhost and loopback hostnames', async () => {
      const service = createService();

      await expect(service.validateUrl('http://localhost:3000')).rejects.toThrow(SsrfSecurityViolationException);
      await expect(service.validateUrl('http://localhost/admin')).rejects.toThrow(SsrfSecurityViolationException);
      await expect(service.validateUrl('http://app.localhost:8080')).rejects.toThrow(SsrfSecurityViolationException);
      await expect(service.validateUrl('http://127.0.0.1:4000')).rejects.toThrow(SsrfSecurityViolationException);
      await expect(service.validateUrl('http://127.0.0.2')).rejects.toThrow(SsrfSecurityViolationException);
      await expect(service.validateUrl('http://[::1]:8080')).rejects.toThrow(SsrfSecurityViolationException);
    });

    it('strictly blocks cloud metadata endpoints (AWS, GCP, Azure, OpenStack)', async () => {
      const service = createService();

      await expect(service.validateUrl('http://169.254.169.254/latest/meta-data/')).rejects.toThrow(
        SsrfSecurityViolationException,
      );
      await expect(service.validateUrl('http://169.254.170.2/v2/metadata')).rejects.toThrow(
        SsrfSecurityViolationException,
      );
      await expect(service.validateUrl('http://metadata.google.internal/computeMetadata/v1/')).rejects.toThrow(
        SsrfSecurityViolationException,
      );
      await expect(service.validateUrl('http://instance-data/latest/meta-data')).rejects.toThrow(
        SsrfSecurityViolationException,
      );
    });

    it('strictly blocks RFC 1918 private IPv4 ranges and link-local', async () => {
      const service = createService();

      // 10.0.0.0/8
      await expect(service.validateUrl('http://10.0.0.1')).rejects.toThrow(SsrfSecurityViolationException);
      await expect(service.validateUrl('http://10.255.255.254')).rejects.toThrow(SsrfSecurityViolationException);

      // 172.16.0.0/12
      await expect(service.validateUrl('http://172.16.0.1')).rejects.toThrow(SsrfSecurityViolationException);
      await expect(service.validateUrl('http://172.31.255.254')).rejects.toThrow(SsrfSecurityViolationException);

      // 192.168.0.0/16
      await expect(service.validateUrl('http://192.168.1.1:8080')).rejects.toThrow(SsrfSecurityViolationException);
      await expect(service.validateUrl('http://192.168.254.254')).rejects.toThrow(SsrfSecurityViolationException);

      // 169.254.0.0/16
      await expect(service.validateUrl('http://169.254.1.1')).rejects.toThrow(SsrfSecurityViolationException);

      // 0.0.0.0/8 and CGNAT 100.64.0.0/10
      await expect(service.validateUrl('http://0.0.0.0')).rejects.toThrow(SsrfSecurityViolationException);
      await expect(service.validateUrl('http://100.64.0.1')).rejects.toThrow(SsrfSecurityViolationException);

      // Multicast 224.0.0.1
      await expect(service.validateUrl('http://224.0.0.1')).rejects.toThrow(SsrfSecurityViolationException);
    });

    it('strictly blocks IPv6 link-local, unique-local, and mapped addresses', async () => {
      const service = createService();

      // IPv6 link local (fe80::)
      await expect(service.validateUrl('http://[fe80::1]/')).rejects.toThrow(SsrfSecurityViolationException);

      // IPv6 unique local (fc00::/7)
      await expect(service.validateUrl('http://[fc00::1]/')).rejects.toThrow(SsrfSecurityViolationException);
      await expect(service.validateUrl('http://[fd12:3456:789a::1]/')).rejects.toThrow(
        SsrfSecurityViolationException,
      );

      // IPv4-mapped private
      await expect(service.validateUrl('http://[::ffff:192.168.1.1]/')).rejects.toThrow(
        SsrfSecurityViolationException,
      );
    });

    it('resolves hostnames via DNS and blocks hosts resolving to private IPs or metadata', async () => {
      const service = createService();

      // Resolves to 127.0.0.1
      await expect(service.validateUrl('http://evil-loopback.internal/exploit')).rejects.toThrow(
        SsrfSecurityViolationException,
      );

      // Resolves to 169.254.169.254
      await expect(service.validateUrl('http://metadata-spoof.attacker.com/meta')).rejects.toThrow(
        SsrfSecurityViolationException,
      );

      // Resolves to 192.168.1.50
      await expect(service.validateUrl('http://private-corp.lan/intranet')).rejects.toThrow(
        SsrfSecurityViolationException,
      );

      // DNS lookup failure
      await expect(service.validateUrl('http://nonexistent-bogus-domain-404.xyz/')).rejects.toThrow(
        SsrfSecurityViolationException,
      );
    });

    it('blocks post-navigation redirects if finalUrl resolves to a private IP', async () => {
      const redirectingDriver: WebCaptureDriver = {
        capture: async () => ({
          finalUrl: 'http://169.254.169.254/latest/meta-data',
          title: 'AWS Metadata',
          cssText: '',
        }),
      };

      const service = createService({ driver: redirectingDriver });

      await expect(
        service.capture({
          url: 'https://legitimate-looking-redirector.com',
        }),
      ).rejects.toThrow(SsrfSecurityViolationException);
    });
  });

  describe('Design Token Harvester & Minimization (< 300 tokens)', () => {
    it('captures page styling and extracts structured design tokens', async () => {
      const service = createService();

      const result = await service.capture({
        url: 'https://design-system.linear.app/brand',
        captureScreenshot: true,
        viewport: { width: 1280, height: 800 },
      });

      expect(result.url).toBe('https://design-system.linear.app/brand');
      expect(result.finalUrl).toBe('https://design-system.linear.app/brand');
      expect(result.pageTitle).toBe('Acme SaaS Design System');

      // Tokens extracted
      expect(result.tokens).toBeDefined();
      expect(result.tokens.color).toHaveProperty('primary');
      expect(result.tokens.typography).toHaveProperty('font-sans');
      expect(result.tokens.spacing).toHaveProperty('spacing-md');
      expect(result.tokens.radius).toHaveProperty('radius-md');

      // Screenshot captured
      expect(result.screenshot).toBeDefined();
      expect(result.screenshot?.mimeType).toBe('image/png');
      expect(result.screenshot?.width).toBe(1280);
      expect(result.screenshot?.height).toBe(800);
      expect(result.screenshot?.base64Data).toBe(Buffer.from('mock-png-buffer-bytes').toString('base64'));

      // Summary is formatted and concise
      expect(result.extractedSummary).toContain('### Web Capture: Acme SaaS Design System');
      expect(result.extractedSummary).toContain('- **Colors**:');
      expect(result.extractedSummary).toContain('- **Typography**:');
      expect(result.extractedSummary).toContain('- **Screenshot**: Captured');

      // Minimization check: Word count is well under ~100 words (~120 tokens, strictly < 300)
      const wordCount = result.extractedSummary.split(/\s+/).length;
      expect(wordCount).toBeLessThan(150);
    });

    it('supports disabling screenshot capture (zero image overhead)', async () => {
      const service = createService();

      const result = await service.capture({
        url: 'https://minimal.design.com',
        captureScreenshot: false,
      });

      expect(result.screenshot).toBeUndefined();
      expect(result.extractedSummary).toContain('Skipped / unavailable');
    });

    it('formats summary cleanly even if some tokens are fallback presets', async () => {
      const emptyCssDriver: WebCaptureDriver = {
        capture: async (params) => ({
          finalUrl: params.url,
          title: 'Barebones Page',
          cssText: '',
          screenshotBuffer: undefined,
        }),
      };

      const service = createService({ driver: emptyCssDriver });

      const result = await service.capture({
        url: 'https://barebones-app.com',
      });

      expect(result.tokens.color).toBeDefined();
      expect(result.tokens.typography).toBeDefined();
      expect(result.extractedSummary).toContain('### Web Capture: Barebones Page');
      expect(result.extractedSummary).toContain('Skipped / unavailable');
    });
  });
});
