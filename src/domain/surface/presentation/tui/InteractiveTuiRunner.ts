import * as readline from 'node:readline/promises';
import { stdin as defaultInput, stdout as defaultOutput } from 'node:process';
import {
  InteractiveTuiSessionBridge,
  type TuiMessageDispatcher,
} from './InteractiveTuiSessionBridge.js';

export interface InteractiveTuiRunnerOptions {
  readonly initialModel?: string;
  readonly dispatch: TuiMessageDispatcher;
  readonly input?: NodeJS.ReadableStream;
  readonly output?: NodeJS.WritableStream;
}

/**
 * Interactive terminal REPL wired directly to the canonical Zavorth Gateway
 * through InteractiveTuiSessionBridge (replaces the parallel Cockpit TUI).
 */
export async function runInteractiveTui(options: InteractiveTuiRunnerOptions): Promise<void> {
  const output = options.output ?? defaultOutput;
  const input = options.input ?? defaultInput;
  const bridge = new InteractiveTuiSessionBridge({
    initialModel: options.initialModel ?? 'auto',
    dispatch: options.dispatch,
  });

  const rl = readline.createInterface({ input, output });
  output.write(
    `\nZavorth Interactive TUI · session=${bridge.sessionId} · model=${bridge.getSnapshot().model}\n` +
      `Commands: /model <name>, /status, /clear, /exit\n\nzavorth> `,
  );

  try {
    for await (const line of rl) {
      const trimmed = line.trim();
      if (!trimmed) {
        output.write('zavorth> ');
        continue;
      }

      const slash = bridge.handleSlashCommand(trimmed);
      if (slash.handled) {
        output.write(`${slash.output}\n`);
        if (slash.shouldExit) break;
        output.write('zavorth> ');
        continue;
      }

      const reply = await bridge.submitInput(trimmed);
      output.write(`\n${reply.content}\n\nzavorth> `);
    }
  } finally {
    rl.close();
  }
}
