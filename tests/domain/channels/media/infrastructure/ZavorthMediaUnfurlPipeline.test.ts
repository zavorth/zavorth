import http from 'node:http';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';
import {
  ZavorthMediaUnfurlPipeline,
  SsrfSecurityValidator,
} from '../../../../../src/domain/channels/media/infrastructure/ZavorthMediaUnfurlPipeline.js';

describe('ZavorthMediaUnfurlPipeline (R7)', () => {
  let server: http.Server;
  let serverPort: number;
  let baseUrl: string;
  let tempDbPath: string;

  // Minimal valid PDF binary
  const minimalPdfBuffer = Buffer.from(
    '%PDF-1.4\n' +
      '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n' +
      '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n' +
      '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n' +
      '4 0 obj\n<< /Length 44 >>\nstream\nBT\n/F1 24 Tf\n100 700 Td\n(Hello Zavorth PDF Document) Tj\nET\nendstream\nendobj\n' +
      '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n' +
      'xref\n0 6\n0000000000 65535 f \n0000000010 00000 n \n0000000060 00000 n \n0000000117 00000 n \n0000000227 00000 n \n0000000320 00000 n \ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n393\n%%EOF\n'
  );

  beforeAll((done) => {
    server = http.createServer((req, res) => {
      const urlPath = req.url || '/';

      if (urlPath === '/article') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(`
          <!DOCTYPE html>
          <html>
            <head>
              <title>Zavorth Architecture Guide</title>
              <meta property="og:title" content="Zavorth Architecture Deep Dive" />
              <meta property="og:description" content="A comprehensive guide to Zavorth agent operating system architecture." />
              <meta property="og:site_name" content="Zavorth Docs" />
              <meta property="og:type" content="article" />
              <meta property="og:image" content="/images/preview.png" />
              <meta property="twitter:card" content="summary_large_image" />
              <meta name="author" content="Zavorth Core Team" />
              <meta property="article:published_time" content="2026-09-02T00:00:00Z" />
              <link rel="icon" href="/favicon.png" />
              <link rel="canonical" href="https://docs.zavorth.ai/architecture" />
            </head>
            <body>
              <header>
                <h1>Zavorth Architecture Deep Dive</h1>
                <p class="byline">By Zavorth Core Team</p>
              </header>
              <main>
                <article>
                  <p>Zavorth provides autonomous agent resilience with 8 advanced capabilities across governance, execution, and cognitive intelligence.</p>
                  <p>The system features strict typing, SSRF validation, multi-tier prompt caching, experiential skill learning, and an interactive workspace canvas panel.</p>
                  <p>Each capability is decoupled and modular, ensuring high performance and reliable orchestration.</p>
                </article>
              </main>
            </body>
          </html>
        `);
        return;
      }

      if (urlPath === '/video-page') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(`
          <!DOCTYPE html>
          <html>
            <head>
              <title>Zavorth Keynote 2026</title>
              <meta property="og:title" content="Zavorth Launch Keynote" />
              <meta property="og:description" content="Watch the keynote presenting Zavorth Agent OS." />
              <meta property="og:type" content="video.other" />
              <meta property="og:image" content="https://img.zavorth.ai/thumb.jpg" />
            </head>
            <body>
              <p>Keynote video stream page</p>
            </body>
          </html>
        `);
        return;
      }

      if (urlPath === '/unsafe-metadata') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end('<html><head><meta property="og:title" content="Unsafe" /><meta property="og:image" content="http://10.0.0.1/private.png" /></head><body><article>unsafe metadata</article></body></html>');
        return;
      }

      if (urlPath === '/sample.pdf') {
        res.writeHead(200, {
          'Content-Type': 'application/pdf',
          'Content-Length': minimalPdfBuffer.length,
        });
        res.end(minimalPdfBuffer);
        return;
      }

      if (urlPath === '/image.png') {
        res.writeHead(200, { 'Content-Type': 'image/png' });
        res.end(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
        return;
      }

      if (urlPath === '/audio.mp3') {
        res.writeHead(200, { 'Content-Type': 'audio/mpeg' });
        res.end(Buffer.from([0xff, 0xfb, 0x90, 0x44, 0x00, 0x00]));
        return;
      }

      if (urlPath === '/video.mp4') {
        res.writeHead(200, { 'Content-Type': 'video/mp4' });
        res.end(Buffer.from([0x00, 0x00, 0x00, 0x20, 0x66, 0x74, 0x79, 0x70]));
        return;
      }

      if (urlPath === '/error-500') {
        res.writeHead(500, { 'Content-Type': 'text/plain' });
        res.end('Internal Server Error');
        return;
      }

      if (urlPath === '/large') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(`<html><head><title>Large</title></head><body>${'x'.repeat(4096)}</body></html>`);
        return;
      }

      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('Not Found');
    });

    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (addr && typeof addr === 'object') {
        serverPort = addr.port;
        baseUrl = `http://127.0.0.1:${serverPort}`;
      }
      done();
    });
  });

  afterAll((done) => {
    if (server) {
      server.close(done);
    } else {
      done();
    }
  });

  beforeEach(() => {
    tempDbPath = path.join(os.tmpdir(), `unfurl_test_${Date.now()}_${Math.random().toString(36).slice(2)}.db`);
  });

  afterEach(() => {
    if (fs.existsSync(tempDbPath)) {
      try {
        fs.unlinkSync(tempDbPath);
      } catch {
        // Ignore cleanup error
      }
    }
  });

  describe('SSRF Security & URL Validation', () => {
    it('blocks loopback IPv4 addresses when allowLocalFetch is false', async () => {
      expect(SsrfSecurityValidator.isIpBlocked('127.0.0.1')).toBe(true);
      expect(SsrfSecurityValidator.isIpBlocked('127.255.255.254')).toBe(true);
      await expect(SsrfSecurityValidator.validateUrl('http://127.0.0.1:8080/test', false)).rejects.toThrow(
        /Blocked IP address/
      );
    });

    it('blocks private IPv4 ranges (10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16)', async () => {
      expect(SsrfSecurityValidator.isIpBlocked('10.0.0.1')).toBe(true);
      expect(SsrfSecurityValidator.isIpBlocked('172.16.0.1')).toBe(true);
      expect(SsrfSecurityValidator.isIpBlocked('172.31.255.255')).toBe(true);
      expect(SsrfSecurityValidator.isIpBlocked('192.168.1.1')).toBe(true);
      await expect(SsrfSecurityValidator.validateUrl('http://10.1.2.3/secret', false)).rejects.toThrow(
        /Blocked IP address/
      );
      await expect(SsrfSecurityValidator.validateUrl('http://192.168.0.1/admin', false)).rejects.toThrow(
        /Blocked IP address/
      );
    });

    it('blocks cloud metadata link-local address (169.254.169.254)', async () => {
      expect(SsrfSecurityValidator.isIpBlocked('169.254.169.254')).toBe(true);
      await expect(
        SsrfSecurityValidator.validateUrl('http://169.254.169.254/latest/meta-data/', false)
      ).rejects.toThrow(/Blocked IP address/);
    });

    it('blocks IPv6 loopback, link-local, and unique local addresses', async () => {
      expect(SsrfSecurityValidator.isIpBlocked('::1')).toBe(true);
      expect(SsrfSecurityValidator.isIpBlocked('fc00::1')).toBe(true);
      expect(SsrfSecurityValidator.isIpBlocked('fe80::1')).toBe(true);
      expect(SsrfSecurityValidator.isIpBlocked('::ffff:127.0.0.1')).toBe(true);
    });

    it('blocks forbidden hostnames like localhost and internal domains', async () => {
      expect(SsrfSecurityValidator.isHostnameBlocked('localhost')).toBe(true);
      expect(SsrfSecurityValidator.isHostnameBlocked('sub.localhost')).toBe(true);
      expect(SsrfSecurityValidator.isHostnameBlocked('server.local')).toBe(true);
      expect(SsrfSecurityValidator.isHostnameBlocked('db.internal')).toBe(true);
      expect(SsrfSecurityValidator.isHostnameBlocked('metadata.google.internal')).toBe(true);
      expect(SsrfSecurityValidator.isHostnameBlocked('2130706433')).toBe(true); // 127.0.0.1 integer
      expect(SsrfSecurityValidator.isHostnameBlocked('0x7f000001')).toBe(true); // 127.0.0.1 hex
    });

    it('blocks non-HTTP protocols', async () => {
      await expect(SsrfSecurityValidator.validateUrl('file:///etc/passwd', false)).rejects.toThrow(
        /Blocked URL scheme/
      );
      await expect(SsrfSecurityValidator.validateUrl('ftp://example.com/file', false)).rejects.toThrow(
        /Blocked URL scheme/
      );
      await expect(SsrfSecurityValidator.validateUrl('javascript:alert(1)', false)).rejects.toThrow(
        /Blocked URL scheme/
      );
    });

    it('permits local fetch when allowLocalFetch is explicitly enabled', async () => {
      const parsed = await SsrfSecurityValidator.validateUrl('http://127.0.0.1:3000/api', true);
      expect(parsed.hostname).toBe('127.0.0.1');
      expect(parsed.pathname).toBe('/api');
    });
  });

  describe('URL Extraction Utility', () => {
    it('extracts and normalizes URLs from text', () => {
      const pipeline = new ZavorthMediaUnfurlPipeline();
      const text = `
        Check out https://zavorth.ai/blog/launch-post. Also see http://github.com/zavorth/zavorth!
        Visit www.example.org/docs?id=123 for details.
        Duplicate check: https://zavorth.ai/blog/launch-post.
      `;
      const urls = pipeline.extractUrls(text);
      expect(urls).toEqual([
        'https://zavorth.ai/blog/launch-post',
        'http://github.com/zavorth/zavorth',
        'https://www.example.org/docs?id=123',
      ]);
    });

    it('returns empty array when text contains no URLs', () => {
      const pipeline = new ZavorthMediaUnfurlPipeline();
      expect(pipeline.extractUrls('No links here at all.')).toEqual([]);
      expect(pipeline.extractUrls('')).toEqual([]);
    });
  });

  describe('HTML Article & OpenGraph Extraction', () => {
    it('unfurls HTML article with OpenGraph and Readability content', async () => {
      const pipeline = new ZavorthMediaUnfurlPipeline({ allowLocalFetch: true });
      const result = await pipeline.unfurl(`${baseUrl}/article`);

      expect(result.contentType).toBe('article');
      expect(result.title).toBe('Zavorth Architecture Deep Dive');
      expect(result.description).toBe('A comprehensive guide to Zavorth agent operating system architecture.');
      expect(result.siteName).toBe('Zavorth Docs');
      expect(result.author).toBe('Zavorth Core Team');
      expect(result.publishedTime).toBe('2026-09-02T00:00:00Z');
      expect(result.imageUrl).toBe(`${baseUrl}/images/preview.png`);
      expect(result.faviconUrl).toBe(`${baseUrl}/favicon.png`);
      expect(result.canonicalUrl).toBe('https://docs.zavorth.ai/architecture');
      expect(result.textContent).toContain('Zavorth provides autonomous agent resilience');
      expect(result.cached).toBe(false);

      // Markdown projection
      expect(result.markdownContent).toContain('### [Zavorth Architecture Deep Dive]');
      expect(result.markdownContent).toContain('**Source:** Zavorth Docs');
      expect(result.markdownContent).toContain('**Type:** article');
      expect(result.markdownContent).toContain('> A comprehensive guide to Zavorth');

      // UI Card projection
      expect(result.uiCardData).toEqual({
        title: 'Zavorth Architecture Deep Dive',
        description: 'A comprehensive guide to Zavorth agent operating system architecture.',
        thumbnail: `${baseUrl}/images/preview.png`,
        badge: 'Article',
      });
    });

    it('unfurls video page metadata correctly', async () => {
      const pipeline = new ZavorthMediaUnfurlPipeline({ allowLocalFetch: true });
      const result = await pipeline.unfurl(`${baseUrl}/video-page`);

      expect(result.contentType).toBe('video');
      expect(result.title).toBe('Zavorth Launch Keynote');
      expect(result.description).toBe('Watch the keynote presenting Zavorth Agent OS.');
      expect(result.uiCardData?.badge).toBe('Video');
    });

    it('does not publish unsafe metadata URLs from public HTML', async () => {
      const pipeline = new ZavorthMediaUnfurlPipeline({ allowLocalFetch: true });
      const result = await pipeline.unfurl(`${baseUrl}/unsafe-metadata`);
      expect(result.imageUrl).toBeUndefined();
    });
  });

  describe('Direct Media (Image, Audio, Video)', () => {
    it('unfurls direct image stream', async () => {
      const pipeline = new ZavorthMediaUnfurlPipeline({ allowLocalFetch: true });
      const result = await pipeline.unfurl(`${baseUrl}/image.png`);

      expect(result.contentType).toBe('image');
      expect(result.title).toBe('image.png');
      expect(result.imageUrl).toBe(`${baseUrl}/image.png`);
      expect(result.uiCardData?.badge).toBe('Image');
    });

    it('unfurls direct audio stream', async () => {
      const pipeline = new ZavorthMediaUnfurlPipeline({ allowLocalFetch: true });
      const result = await pipeline.unfurl(`${baseUrl}/audio.mp3`);

      expect(result.contentType).toBe('audio');
      expect(result.title).toBe('audio.mp3');
      expect(result.uiCardData?.badge).toBe('Audio');
    });

    it('unfurls direct video stream', async () => {
      const pipeline = new ZavorthMediaUnfurlPipeline({ allowLocalFetch: true });
      const result = await pipeline.unfurl(`${baseUrl}/video.mp4`);

      expect(result.contentType).toBe('video');
      expect(result.title).toBe('video.mp4');
      expect(result.uiCardData?.badge).toBe('Video');
    });
  });

  describe('PDF Document Extraction', () => {
    it('extracts text and page count from PDF document', async () => {
      const pipeline = new ZavorthMediaUnfurlPipeline({ allowLocalFetch: true });
      const result = await pipeline.unfurl(`${baseUrl}/sample.pdf`);

      expect(result.contentType).toBe('pdf');
      expect(result.title).toBe('sample.pdf');
      expect(result.description).toContain('PDF Document (1 page)');
      expect(result.textContent).toContain('Hello Zavorth PDF Document');
      expect(result.uiCardData?.badge).toBe('PDF');
      expect(result.markdownContent).toContain('**Type:** pdf');
    });
  });

  describe('Multi-Tier Caching (Memory + SQLite)', () => {
    it('caches unfurled results and serves cache on subsequent requests', async () => {
      const pipeline = new ZavorthMediaUnfurlPipeline({
        allowLocalFetch: true,
        cacheDbPath: tempDbPath,
      });

      const first = await pipeline.unfurl(`${baseUrl}/article`);
      expect(first.cached).toBe(false);

      const second = await pipeline.unfurl(`${baseUrl}/article`);
      expect(second.cached).toBe(true);
      expect(second.title).toBe(first.title);

      // Force refresh bypasses cache
      const third = await pipeline.unfurl(`${baseUrl}/article`, { forceRefresh: true });
      expect(third.cached).toBe(false);
    });

    it('restores cached results from SQLite in a new pipeline instance', async () => {
      const first = new ZavorthMediaUnfurlPipeline({ allowLocalFetch: true, cacheDbPath: tempDbPath });
      await first.unfurl(`${baseUrl}/article`);
      first.close();
      const second = new ZavorthMediaUnfurlPipeline({ allowLocalFetch: true, cacheDbPath: tempDbPath });
      await expect(second.unfurl(`${baseUrl}/article`)).resolves.toMatchObject({ cached: true });
      second.close();
    });

    it('clearCache removes all entries from memory and SQLite', async () => {
      const pipeline = new ZavorthMediaUnfurlPipeline({
        allowLocalFetch: true,
        cacheDbPath: tempDbPath,
      });

      await pipeline.unfurl(`${baseUrl}/article`);
      pipeline.clearCache();

      const afterClear = await pipeline.unfurl(`${baseUrl}/article`);
      expect(afterClear.cached).toBe(false);
    });
  });

  describe('Batch & Message Processing', () => {
    it('unfurlBatch processes multiple URLs concurrently', async () => {
      const pipeline = new ZavorthMediaUnfurlPipeline({ allowLocalFetch: true });
      const urls = [`${baseUrl}/article`, `${baseUrl}/image.png`, `${baseUrl}/sample.pdf`];
      const batchResult = await pipeline.unfurlBatch(urls);

      expect(batchResult.size).toBe(3);
      expect(batchResult.get(`${baseUrl}/article`)?.contentType).toBe('article');
      expect(batchResult.get(`${baseUrl}/image.png`)?.contentType).toBe('image');
      expect(batchResult.get(`${baseUrl}/sample.pdf`)?.contentType).toBe('pdf');
    });

    it('processMessage extracts URLs and augments message with markdown previews', async () => {
      const pipeline = new ZavorthMediaUnfurlPipeline({ allowLocalFetch: true });
      const msg = `Please review this reference: ${baseUrl}/article and check the image at ${baseUrl}/image.png`;
      const processed = await pipeline.processMessage(msg);

      expect(processed.urls.length).toBe(2);
      expect(processed.results.length).toBe(2);
      expect(processed.augmentedMarkdown).toContain('Attached Link Previews:');
      expect(processed.augmentedMarkdown).toContain('### [Zavorth Architecture Deep Dive]');
      expect(processed.augmentedMarkdown).toContain('### [image.png]');
    });
  });

  describe('Error Handling & Resilience', () => {
    it('throws when HTTP status is 500 or 404', async () => {
      const pipeline = new ZavorthMediaUnfurlPipeline({ allowLocalFetch: true });
      await expect(pipeline.unfurl(`${baseUrl}/error-500`)).rejects.toThrow(/HTTP fetch failed with status 500/);
      await expect(pipeline.unfurl(`${baseUrl}/not-found`)).rejects.toThrow(/HTTP fetch failed with status 404/);
    });

    it('enforces the configured response download limit', async () => {
      const pipeline = new ZavorthMediaUnfurlPipeline({ allowLocalFetch: true, maxDownloadBytes: 128 });
      await expect(pipeline.unfurl(`${baseUrl}/large`)).rejects.toThrow(/download exceeds/i);
    });

    it('normalizes invalid timeout values instead of creating an unbounded timer', async () => {
      const pipeline = new ZavorthMediaUnfurlPipeline({ allowLocalFetch: true, defaultTimeoutMs: 1000 });
      await expect(pipeline.unfurl(`${baseUrl}/article`, { timeoutMs: Number.NaN })).resolves.toMatchObject({ contentType: 'article' });
    });
  });
});
