import { spawn } from "child_process";

export const isWindows = () => process.platform === "win32";

const quoteWindowsArg = (value: string): string => {
  const text = String(value ?? "");
  if (!text) return '""';
  if (!/[\s"&()<>^|%!]/.test(text)) return text;
  return `"${text.replace(/(["^&|<>()%!])/g, "^$1")}"`;
};

const WINDOWS_SCRIPT_EXTENSIONS = new Set([".cmd", ".bat", ".com"]);

function quotePowerShellSingle(value: string): string {
  return `'${String(value ?? "").replace(/'/g, "''")}'`;
}

const resolveSpawn = (command: string, args: string[]) => {
  if (!isWindows()) {
    return { command, args };
  }
  const lastSeparator = Math.max(command.lastIndexOf("\\"), command.lastIndexOf("/"));
  const lastDot = command.lastIndexOf(".");
  const extension = lastDot > lastSeparator ? command.slice(lastDot).toLowerCase() : "";
  if (extension && !WINDOWS_SCRIPT_EXTENSIONS.has(extension)) {
    // Native executables spawn directly: no shell parsing, no quoting bugs,
    // faster, and a smaller trust surface than routing through cmd.exe.
    return { command, args };
  }
  // Shell shims (.cmd/.bat) and bare names can only run inside cmd.exe.
  // cmd.exe does not accept forward slashes in the program path, so the
  // executable is normalized to backslashes (arguments are left untouched:
  // they may legitimately contain slashes or URLs).
  const program = extension ? command.replace(/\//g, "\\") : command;
  const needsShellEscape = /[\s"&()<>^|%!]/.test(program);
  if (extension && WINDOWS_SCRIPT_EXTENSIONS.has(extension) && needsShellEscape) {
    // cmd.exe cannot execute a lone quoted program path with spaces, no
    // matter the quoting form. PowerShell single-quoted invocation bypasses
    // cmd's double-quote parsing entirely and always resolves correctly.
    const psCommand = ["&", quotePowerShellSingle(program), ...args.map(quotePowerShellSingle)].join(" ");
    return {
      command: "powershell.exe",
      args: ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", psCommand],
    };
  }
  const commandLine = [program, ...args].map(quoteWindowsArg).join(" ");
  return {
    command: process.env.ComSpec || "cmd.exe",
    args: ["/d", "/s", "/c", commandLine],
  };
};

export type ProcessRunResult = {
  ok: boolean;
  code: number | null;
  stdout: string;
  stderr: string;
  timedOut: boolean;
  error: string | null;
};

export const runProcess = (
  command: string,
  args: string[],
  { env, timeoutMs = 3000 }: { env?: Record<string, string | undefined>; timeoutMs?: number } = {}
): Promise<ProcessRunResult> =>
  new Promise((resolve) => {
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    let settled = false;
    const spawnTarget = resolveSpawn(command, args);

    const child = spawn(spawnTarget.command, spawnTarget.args, {
      env,
      stdio: ["ignore", "pipe", "pipe"],
      shell: false,
    });
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGKILL");
    }, timeoutMs);

    const done = (result: ProcessRunResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(result);
    };

    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString();
    });

    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });

    child.on("error", (error) => {
      done({
        ok: false,
        code: null,
        stdout: stdout.trim(),
        stderr: stderr.trim(),
        timedOut,
        error: (error as NodeJS.ErrnoException)?.message || "spawn_error",
      });
    });

    child.on("close", (code) => {
      done({
        ok: !timedOut && code === 0,
        code,
        stdout: stdout.trim(),
        stderr: stderr.trim(),
        timedOut,
        error: timedOut ? "timeout" : null,
      });
    });
  });
