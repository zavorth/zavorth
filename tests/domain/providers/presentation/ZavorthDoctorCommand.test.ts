import {
  parseDoctorArgs,
  runZavorthDoctorCommand,
} from '../../../../src/presentation/cli/doctor/ZavorthDoctorCommand';
import { ProviderDoctorService } from '../../../../src/domain/providers/application/services/ProviderDoctorService';

describe('ZavorthDoctorCommand', () => {
  let stdoutWriteSpy: jest.SpyInstance;

  beforeEach(() => {
    stdoutWriteSpy = jest.spyOn(process.stdout, 'write').mockImplementation(() => true);
  });

  afterEach(() => {
    stdoutWriteSpy.mockRestore();
  });

  it('parses doctor command flags correctly', () => {
    expect(parseDoctorArgs(['--help']).isHelp).toBe(true);
    expect(parseDoctorArgs(['-h']).isHelp).toBe(true);
    expect(parseDoctorArgs(['--json']).options.json).toBe(true);
    expect(parseDoctorArgs(['--verbose']).options.verbose).toBe(true);
    expect(parseDoctorArgs(['-v']).options.verbose).toBe(true);
  });

  it('prints help message and exits 0 on --help', async () => {
    const exitCode = await runZavorthDoctorCommand(['--help']);

    expect(exitCode).toBe(0);
    const output = stdoutWriteSpy.mock.calls.map((c) => c[0]).join('');
    expect(output).toContain('Usage: zavorth doctor [options]');
    expect(output).toContain('--json');
    expect(output).toContain('--verbose');
  });

  it('prints formatted diagnostic report and returns 0 when providers ready', async () => {
    const mockService = {
      auditUniversalProviders: jest.fn().mockReturnValue({
        timestamp: '2026-11-05T00:00:00.000Z',
        ready: true,
        configuredCount: 2,
        totalProvidersCount: 40,
        providers: [
          {
            id: 'openai',
            name: 'OpenAI',
            category: 'cloud',
            configured: true,
            secretEnvKeys: ['OPENAI_API_KEY'],
            modelHint: 'gpt-4o',
            source: 'env',
            protocol: 'openai_compatible',
            supportsVision: true,
            healthStatus: 'healthy',
          },
        ],
        recommendations: ['Keep backup provider ready'],
        nextActions: ['zavorth desktop'],
        contentNegotiation: {
          active: true,
          multimodalReadyProviders: ['OpenAI'],
          textOnlyProviders: [],
          extractorReady: true,
          recommendations: [],
        },
      }),
    };

    const exitCode = await runZavorthDoctorCommand([], mockService as unknown as ProviderDoctorService);

    expect(exitCode).toBe(0);
    const output = stdoutWriteSpy.mock.calls.map((c) => c[0]).join('');
    expect(output).toContain('Zavorth Doctor');
    expect(output).toContain('Status: Ready');
    expect(output).toContain('OpenAI');
    expect(output).toContain('Multimodal');
  });

  it('outputs raw JSON when --json is provided', async () => {
    const mockReport = {
      timestamp: '2026-11-05T00:00:00.000Z',
      ready: true,
      configuredCount: 1,
      totalProvidersCount: 40,
      providers: [],
      recommendations: [],
      nextActions: [],
      contentNegotiation: {
        active: false,
        multimodalReadyProviders: [],
        textOnlyProviders: [],
        extractorReady: true,
        recommendations: [],
      },
    };

    const mockService = {
      auditUniversalProviders: jest.fn().mockReturnValue(mockReport),
    };

    const exitCode = await runZavorthDoctorCommand(['--json'], mockService as unknown as ProviderDoctorService);

    expect(exitCode).toBe(0);
    const output = stdoutWriteSpy.mock.calls.map((c) => c[0]).join('');
    const parsed = JSON.parse(output);
    expect(parsed.ready).toBe(true);
    expect(parsed.configuredCount).toBe(1);
  });

  it('returns 1 when no providers are configured', async () => {
    const mockService = {
      auditUniversalProviders: jest.fn().mockReturnValue({
        timestamp: '2026-11-05T00:00:00.000Z',
        ready: false,
        configuredCount: 0,
        totalProvidersCount: 40,
        providers: [],
        recommendations: ['Configure a provider'],
        nextActions: ['zavorth setup'],
        contentNegotiation: {
          active: false,
          multimodalReadyProviders: [],
          textOnlyProviders: [],
          extractorReady: true,
          recommendations: [],
        },
      }),
    };

    const exitCode = await runZavorthDoctorCommand([], mockService as unknown as ProviderDoctorService);
    expect(exitCode).toBe(1);
    const output = stdoutWriteSpy.mock.calls.map((c) => c[0]).join('');
    expect(output).toContain('Status: Setup Required');
  });
});
