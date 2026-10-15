import childProcess from 'child_process';
import {
  ACL_TARGET_ENV_VAR,
  ZavorthSecurityScannerTool,
} from '../../../../src/domain/ecosystem/tools/ZavorthSecurityScannerTool.js';
import { parseSerializedToolFailure } from '../../../../src/domain/ecosystem/tools/ToolExecutionFailure.js';

/**
 * P0 security regression suite: the former Windows file_permissions action
 * interpolated the LLM-controlled target path into a
 * `powershell -Command "Get-Acl '<path>' ..."` script (command injection,
 * HIGH). The ACL report now uses execFile with a constant -EncodedCommand
 * argv, and the path travels exclusively through an inert environment
 * variable. Every payload below must stay out of argv entirely.
 *
 * Gated to win32 because the vulnerable (and rewritten) code path is the
 * Windows ACL transport; the POSIX branch already used vectorized `ls` argv.
 */
const describeWin32 = process.platform === 'win32' ? describe : describe.skip;

const CANNED_ACL_REPORT = [
  '',
  'Path   : C:\\temp\\config.json',
  'Owner  : BUILTIN\\Administrators',
  'Group  : ZAVORTH\\None',
  'Access : Everyone Allow  ReadAndExecute, Synchronize',
  '',
].join('\n');

const ADVERSARIAL_PATHS = [
  `C:\\temp\\config'; whoami; #`,
  `C:\\temp\\config" ; start calc`,
  `C:\\temp\\config | whoami`,
  `$(whoami)`,
  `C:\\temp\\config\nnewline`,
];

/** Shell metacharacters and command names that must never appear in argv. */
const FORBIDDEN_ARGV_MARKERS = ['whoami', 'calc', ';', '|', '&', '$(', '"', '\n'];

type ExecFileInvocation = {
  command: string;
  args: readonly string[];
  env: Record<string, string | undefined>;
};

type ExecFileRecorder = {
  invocations: ExecFileInvocation[];
  makeNextCallFail: () => void;
};

/**
 * Intercept child_process.execFile: record command/args/env, then answer with
 * a canned ACL report (or a failure on demand). No real subprocess is ever
 * launched by this suite.
 */
function recordExecFile(): ExecFileRecorder {
  const invocations: ExecFileInvocation[] = [];
  let nextCallFails = false;
  const implementation = (
    command: string,
    args: readonly string[] | undefined | null,
    options: unknown,
    maybeCallback: unknown,
  ): childProcess.ChildProcess => {
    const optionsRecord = options && typeof options === 'object' ? (options as Record<string, unknown>) : {};
    invocations.push({
      command,
      args: args ?? [],
      env: (optionsRecord.env as Record<string, string | undefined> | undefined) ?? {},
    });
    const callback = typeof options === 'function' ? options : maybeCallback;
    if (typeof callback === 'function') {
      const fail = nextCallFails;
      nextCallFails = false;
      if (fail) {
        (callback as (error: childProcess.ExecFileException | null, stdout: string) => void)(
          Object.assign(new Error('ACL subprocess failed'), { code: 1 }),
          '',
        );
      } else {
        (callback as (error: childProcess.ExecFileException | null, stdout: string) => void)(null, CANNED_ACL_REPORT);
      }
    }
    return null as unknown as childProcess.ChildProcess;
  };
  jest.spyOn(childProcess, 'execFile').mockImplementation(implementation as unknown as never);
  return {
    invocations,
    makeNextCallFail: () => {
      nextCallFails = true;
    },
  };
}

/** Guard every child_process entry point except the spied execFile. */
function installForbiddenGuards(): Array<ReturnType<typeof jest.spyOn>> {
  const forbidden = (): never => {
    throw new Error('Unexpected child_process invocation during the ACL report.');
  };
  return [
    jest.spyOn(childProcess, 'exec').mockImplementation(forbidden),
    jest.spyOn(childProcess, 'spawn').mockImplementation(forbidden),
    jest.spyOn(childProcess, 'execSync').mockImplementation(forbidden),
    jest.spyOn(childProcess, 'execFileSync').mockImplementation(forbidden),
    jest.spyOn(childProcess, 'spawnSync').mockImplementation(forbidden),
  ];
}

describeWin32('ZavorthSecurityScannerTool file_permissions ACL transport (win32)', () => {
  let tool: ZavorthSecurityScannerTool;

  beforeEach(() => {
    tool = new ZavorthSecurityScannerTool();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it.each(ADVERSARIAL_PATHS)('keeps %j out of the subprocess argv (injection-proof transport)', async (payload: string) => {
    const recorder = recordExecFile();
    const guards = installForbiddenGuards();

    const result = await tool.execute({ action: 'file_permissions', target_path: payload });

    // Output format preserved from the previous contract.
    expect(result).toBe(`File permissions for ${payload}:\n${CANNED_ACL_REPORT}`);
    expect(recorder.invocations).toHaveLength(1);

    const invocation = recorder.invocations[0];
    expect(invocation.command).toBe('powershell.exe');

    // Proof (a): argv is the constant vectorized command — no target-derived
    // text, no shell metacharacters; `;`, `|`, `$()` stay literal data in env.
    expect(invocation.args).toHaveLength(4);
    expect(invocation.args[0]).toBe('-NoProfile');
    expect(invocation.args[1]).toBe('-NonInteractive');
    expect(invocation.args[2]).toBe('-EncodedCommand');
    const serializedArgs = invocation.args.join(' ');
    for (const marker of FORBIDDEN_ARGV_MARKERS) {
      expect(serializedArgs).not.toContain(marker);
    }
    expect(serializedArgs).not.toContain(payload);

    // The encoded command decodes to the fixed script that reads the path
    // only from the environment variable.
    const decodedCommand = Buffer.from(invocation.args[3], 'base64').toString('utf16le');
    expect(decodedCommand).toBe(`Get-Acl -LiteralPath $env:${ACL_TARGET_ENV_VAR} | Format-List`);

    // Proof (b): the payload travels exclusively as inert environment data.
    expect(invocation.env[ACL_TARGET_ENV_VAR]).toBe(payload);

    // No other subprocess entry point was touched.
    for (const guard of guards) {
      expect(guard).not.toHaveBeenCalled();
    }
  });

  it('surfaces an ACL subprocess failure as the canonical payload', async () => {
    const recorder = recordExecFile();
    recorder.makeNextCallFail();

    const result = await tool.execute({ action: 'file_permissions', target_path: 'C:\\temp\\config.json' });

    const failure = parseSerializedToolFailure(result);
    expect(failure).not.toBeNull();
    expect(failure?.success).toBe(false);
    expect(failure?.code).toBe('PROCESS_ERROR');
  });
});
