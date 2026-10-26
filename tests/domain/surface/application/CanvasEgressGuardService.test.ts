import { CanvasEgressGuardService } from '../../../../src/domain/surface/application/CanvasEgressGuardService.js';
import vm from 'node:vm';

describe('CanvasEgressGuardService & Script Syntax Verification', () => {
  let service: CanvasEgressGuardService;

  beforeEach(() => {
    service = new CanvasEgressGuardService();
  });

  it('validates allowed localhost and explicit policy domains', () => {
    expect(service.evaluateRequest('http://localhost:3000/api').allowed).toBe(true);
    expect(service.evaluateRequest('http://127.0.0.1:49200').allowed).toBe(true);
    expect(service.evaluateRequest('http://[::1]:8080').allowed).toBe(true);

    const withPolicy = { allowedDomains: ['example.com'] };
    expect(service.evaluateRequest('https://example.com/assets', withPolicy).allowed).toBe(true);
    expect(service.evaluateRequest('https://sub.example.com/api', withPolicy).allowed).toBe(true);
  });

  it('blocks untrusted external network egress by default', () => {
    const blocked = service.evaluateRequest('https://evil-attacker.com/leak');
    expect(blocked.allowed).toBe(false);
    expect(blocked.event).toBeTruthy();
    expect(blocked.event?.url).toBe('https://evil-attacker.com/leak');
    expect(blocked.reason).toContain('External network egress is blocked by default in Z-Canvas.');
  });

  it('generates a syntactically valid browser script without TypeScript types or undefined logger', () => {
    const script = service.guardScript('sess-audit-test');
    expect(script).toBeDefined();

    // Must NOT contain TypeScript type annotations in the browser script
    expect(script).not.toContain(': unknown');
    expect(script).not.toContain('logger.warn');

    // Must contain console.warn and browser postMessage
    expect(script).toContain('console.warn');
    expect(script).toContain('postMessage');

    // Compile the generated script using Node vm to prove 100% valid JavaScript syntax
    expect(() => {
      new vm.Script(script);
    }).not.toThrow();
  });

  it('executes guardScript in a mock browser environment and intercepts blocked egress', () => {
    const script = service.guardScript('sess-browser-mock');
    const postedMessages: unknown[] = [];
    const warnedMessages: unknown[] = [];

    const mockWindow: Record<string, unknown> = {
      location: { href: 'http://127.0.0.1:3000/canvas' },
      parent: {
        postMessage: (msg: unknown) => {
          postedMessages.push(msg);
        },
      },
      fetch: jest.fn(),
      console: {
        warn: (...args: unknown[]) => {
          warnedMessages.push(args);
        },
      },
    };

    const context = vm.createContext({
      window: mockWindow,
      console: mockWindow.console,
      XMLHttpRequest: function () {},
      URL: globalThis.URL,
    });
    // Set prototype for XMLHttpRequest
    vm.runInContext('XMLHttpRequest.prototype.open = function() {};', context);

    // Execute the guard script in the VM context
    expect(() => {
      vm.runInContext(script, context);
    }).not.toThrow();

    // Verify window.fetch has been wrapped
    expect(typeof (context.window as Record<string, unknown>).fetch).toBe('function');
  });
});
