import { WebCaptureTool } from '../../../../src/domain/ecosystem/tools/WebCaptureTool.js';
import type { WebCaptureService, WebCaptureResult } from '../../../../src/domain/surface/design/WebCaptureService.js';
import { SsrfSecurityViolationException } from '../../../../src/domain/security/SsrfSecurityViolationException.js';

type AnyAsPartial = {
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;

describe('WebCaptureTool (zavorth_web_capture)', () => {
  it('exposes correct metadata and parameter schema', () => {
    const tool = new WebCaptureTool({
      webCaptureService: asPartial<WebCaptureService>({}),
    });

    expect(tool.name).toBe('zavorth_web_capture');
    expect(tool.description).toContain('external web page');
    expect(tool.parameters.properties.url).toBeDefined();
    expect(tool.parameters.properties.capture_screenshot).toBeDefined();
    expect(tool.parameters.properties.width).toBeDefined();
    expect(tool.parameters.properties.height).toBeDefined();
    expect(tool.parameters.properties.timeout_ms).toBeDefined();
    expect(tool.parameters.required).toContain('url');
  });

  it('rejects execution if url is missing or empty', async () => {
    const tool = new WebCaptureTool({
      webCaptureService: asPartial<WebCaptureService>({}),
    });

    await expect(tool.execute({})).rejects.toThrow('Field "url" is required for zavorth_web_capture.');
    await expect(tool.execute({ url: '   ' })).rejects.toThrow('Field "url" is required for zavorth_web_capture.');
  });

  it('executes web capture with default options and returns structured summary', async () => {
    const mockResult: WebCaptureResult = {
      url: 'https://stripe.com',
      finalUrl: 'https://stripe.com',
      pageTitle: 'Stripe — Financial Infrastructure',
      tokens: {
        id: 'tokens-mock',
        name: 'Brand Tokens (stripe.com)',
        color: {
          primary: '#635bff',
          background: '#0a2540',
          surface: '#ffffff',
          text: '#0a2540',
        },
        spacing: { md: '16px' },
        typography: { sans: 'sohne-var, system-ui' },
        radius: { md: '4px' },
        shadow: {},
      },
      screenshot: {
        base64Data: 'mock-b64-bytes',
        mimeType: 'image/png',
        width: 1280,
        height: 800,
      },
      extractedSummary: '### Web Capture: Stripe — Financial Infrastructure (`https://stripe.com`)\n- **Colors**: Primary `#635bff` | Bg `#0a2540`\n- **Screenshot**: Captured (1280x800 PNG)',
      warnings: [],
    };

    let capturedOptions: unknown = null;
    const mockService = asPartial<WebCaptureService>({
      capture: async (opts: unknown) => {
        capturedOptions = opts;
        return mockResult;
      },
    });

    const tool = new WebCaptureTool({ webCaptureService: mockService });
    const output = await tool.execute({
      url: 'https://stripe.com',
    });

    expect(output).toBe(mockResult.extractedSummary);
    expect(capturedOptions).toEqual({
      url: 'https://stripe.com',
      captureScreenshot: true,
      viewport: { width: 1280, height: 800 },
      timeoutMs: 15000,
    });
  });

  it('passes custom viewport, timeout, and capture_screenshot arguments', async () => {
    let capturedOptions: unknown = null;
    const mockService = asPartial<WebCaptureService>({
      capture: async (opts: unknown) => {
        capturedOptions = opts;
        return {
          url: 'https://linear.app',
          finalUrl: 'https://linear.app',
          pageTitle: 'Linear',
          tokens: { id: 't1', name: 't', color: {}, spacing: {}, typography: {}, radius: {}, shadow: {} },
          extractedSummary: 'Summary',
          warnings: [],
        };
      },
    });

    const tool = new WebCaptureTool({ webCaptureService: mockService });
    await tool.execute({
      url: 'https://linear.app',
      capture_screenshot: false,
      width: 1920,
      height: 1080,
      timeout_ms: 25000,
    });

    expect(capturedOptions).toEqual({
      url: 'https://linear.app',
      captureScreenshot: false,
      viewport: { width: 1920, height: 1080 },
      timeoutMs: 25000,
    });
  });

  it('propagates SsrfSecurityViolationException directly when SSRF guard triggers', async () => {
    const mockService = asPartial<WebCaptureService>({
      capture: async () => {
        throw new SsrfSecurityViolationException({
          url: 'http://169.254.169.254',
          reason: 'Cloud metadata blocked',
          blockedHost: '169.254.169.254',
        });
      },
    });

    const tool = new WebCaptureTool({ webCaptureService: mockService });

    await expect(tool.execute({ url: 'http://169.254.169.254' })).rejects.toThrow(
      SsrfSecurityViolationException,
    );
  });
});
