import { describe, expect, it, beforeEach } from '@jest/globals';
import { UnifiedSlashCommandHandler } from '../../../src/presentation/cli/commands/UnifiedSlashCommandHandler.js';
import type { CliWriter, ZavorthCliRuntime, ZavorthCliFlags } from '../../../src/presentation/cli/ZavorthCliContract.js';
import { getGlobalAgentOutputStyleService } from '../../../src/domain/surface/experience/AgentOutputStyleService.js';

describe('UnifiedSlashCommandHandler - /output_style and /brief (Onda 5)', () => {
  let lines: string[];
  let errors: string[];
  let writer: CliWriter;
  let dummyRuntime: ZavorthCliRuntime;
  let dummyFlags: ZavorthCliFlags;

  beforeEach(() => {
    lines = [];
    errors = [];
    writer = {
      line: (msg: string) => lines.push(msg),
      write: (msg: string) => lines.push(msg),
      error: (msg: string) => errors.push(msg),
      clear: () => {
        lines = [];
        errors = [];
      },
    };

    dummyRuntime = {
      cwd: process.cwd(),
      projectRoot: process.cwd(),
    } as unknown as ZavorthCliRuntime;

    dummyFlags = {
      sessionId: 'test-session-onda5',
    } as unknown as ZavorthCliFlags;
  });

  describe('/output_style command', () => {
    it('detects /output_style and /output-style as recognized slash commands', () => {
      expect(UnifiedSlashCommandHandler.isSlashCommand('/output_style')).toBe(true);
      expect(UnifiedSlashCommandHandler.isSlashCommand('/output_style concise')).toBe(true);
      expect(UnifiedSlashCommandHandler.isSlashCommand('/output-style')).toBe(true);
    });

    it('lists available output styles when invoked with no args or "list"', async () => {
      const result = await UnifiedSlashCommandHandler.handle(
        '/output_style',
        dummyRuntime,
        dummyFlags,
        writer
      );

      expect(result).not.toBeNull();
      expect(result?.ok).toBe(true);
      expect(lines.some(l => l.includes('Zavorth Output Styles'))).toBe(true);
      expect(lines.some(l => l.includes('concise'))).toBe(true);
      expect(lines.some(l => l.includes('explanatory'))).toBe(true);
      expect(lines.some(l => l.includes('code_only'))).toBe(true);
    });

    it('updates output style for the session when valid style is provided', async () => {
      const result = await UnifiedSlashCommandHandler.handle(
        '/output_style code_only',
        dummyRuntime,
        dummyFlags,
        writer
      );

      expect(result).not.toBeNull();
      expect(result?.ok).toBe(true);
      expect(lines.some(l => l.includes('Output style updated to:'))).toBe(true);

      const active = getGlobalAgentOutputStyleService().getActiveStyle('test-session-onda5');
      expect(active.id).toBe('code_only');
    });

    it('rejects invalid style identifier with descriptive error', async () => {
      const result = await UnifiedSlashCommandHandler.handle(
        '/output_style invalid_unknown_style',
        dummyRuntime,
        dummyFlags,
        writer
      );

      expect(result).not.toBeNull();
      expect(result?.ok).toBe(false);
      expect(errors.some(e => e.includes('Invalid output style'))).toBe(true);
    });
  });

  describe('/brief command', () => {
    it('detects /brief and /morning_brief as recognized slash commands', () => {
      expect(UnifiedSlashCommandHandler.isSlashCommand('/brief')).toBe(true);
      expect(UnifiedSlashCommandHandler.isSlashCommand('/morning_brief')).toBe(true);
    });

    it('composes and renders executive morning brief', async () => {
      const result = await UnifiedSlashCommandHandler.handle(
        '/brief',
        dummyRuntime,
        dummyFlags,
        writer
      );

      expect(result).not.toBeNull();
      expect(result?.ok).toBe(true);
      expect(lines.some(l => l.includes('Zavorth Sovereign Morning Executive Brief'))).toBe(true);
      expect(lines.some(l => l.includes('Posture'))).toBe(true);
    });

    it('renders voice synthesis indicator when invoked with --voice flag', async () => {
      const result = await UnifiedSlashCommandHandler.handle(
        '/brief --voice',
        dummyRuntime,
        dummyFlags,
        writer
      );

      expect(result).not.toBeNull();
      expect(result?.ok).toBe(true);
      expect(lines.some(l => l.includes('Natural Voice Synthesis Ready'))).toBe(true);
    });
  });
});
