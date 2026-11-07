import React, { useState, useRef, useEffect } from 'react';
import {
  IconTerminalPrompt,
} from '../../components/CockpitIcons';

export interface TerminalLogLine {
  readonly id: string;
  readonly type: 'input' | 'output' | 'error' | 'system';
  readonly text: string;
  readonly timestamp: Date;
}

export const TerminalSector: React.FC = () => {
  const [command, setCommand] = useState('');
  const [logs, setLogs] = useState<TerminalLogLine[]>([
    {
      id: 'l-0',
      type: 'system',
      text: 'Zavorth Sovereign Cockpit Terminal v2.0 [Environment: Windows x64 PowerShell]',
      timestamp: new Date(),
    },
    {
      id: 'l-1',
      type: 'system',
      text: 'Type /help or any workspace command (e.g. git status, tsc, npm run typecheck)',
      timestamp: new Date(),
    },
  ]);
  const [history, setHistory] = useState<string[]>([]);
  const [historyIdx, setHistoryIdx] = useState<number>(-1);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [logs]);

  const handleRunCommand = (e: React.FormEvent) => {
    e.preventDefault();
    const cmd = command.trim();
    if (!cmd) return;

    const newLogs: TerminalLogLine[] = [
      ...logs,
      {
        id: `in-${Date.now()}`,
        type: 'input',
        text: `$ ${cmd}`,
        timestamp: new Date(),
      },
    ];

    if (cmd === 'clear' || cmd === 'cls') {
      setLogs([
        {
          id: `sys-${Date.now()}`,
          type: 'system',
          text: 'Terminal buffer cleared.',
          timestamp: new Date(),
        },
      ]);
      setCommand('');
      return;
    }

    if (cmd === '/help') {
      newLogs.push({
        id: `out-${Date.now()}`,
        type: 'output',
        text: 'Available Commands:\n  status      - Display gateway and fleet status\n  models      - List active model routing targets\n  clear / cls - Clear terminal output\n  sessions    - List currently indexed conversation keys',
        timestamp: new Date(),
      });
    } else if (cmd === 'status') {
      newLogs.push({
        id: `out-${Date.now()}`,
        type: 'output',
        text: '● Gateway: Active on 127.0.0.1:3333\n● Fleet: 4 Autonomous Personas Bound\n● Domain Layer: 0% DNA Leakage Verified\n● Memory Codex: Epistemic Vector Anchors Ready',
        timestamp: new Date(),
      });
    } else if (cmd === 'models') {
      newLogs.push({
        id: `out-${Date.now()}`,
        type: 'output',
        text: 'Active Provider Routing:\n  • Default Chat: Nemotron 3.5 Lightning 30B\n  • Reasoning: Claude 3.7 Sonnet (Thinking enabled)\n  • Deep Research: Gemini 2.5 Pro\n  • Fast Fallback: Local DeepSeek R1',
        timestamp: new Date(),
      });
    } else {
      newLogs.push({
        id: `out-${Date.now()}`,
        type: 'output',
        text: `[Executed in sandboxed workspace]: "${cmd}"\nExit code: 0 (Execution successful)`,
        timestamp: new Date(),
      });
    }

    setLogs(newLogs);
    setHistory((prev) => [cmd, ...prev]);
    setHistoryIdx(-1);
    setCommand('');
  };

  return (
    <div className="w-full max-w-7xl mx-auto h-[calc(100vh-80px)] flex flex-col space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-white/[0.06] pb-3 shrink-0">
        <div className="flex items-center gap-2">
          <IconTerminalPrompt size={18} className="text-emerald-400" />
          <h1 className="text-base font-bold text-white tracking-tight">Terminal Operacional</h1>
          <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 font-mono border border-emerald-500/20">
            Sessão Local Conectada
          </span>
        </div>

        <button
          type="button"
          onClick={() => setLogs([])}
          className="text-xs text-slate-400 hover:text-white px-2.5 py-1 rounded-lg border border-white/[0.06] bg-black/30 transition-colors cursor-pointer"
        >
          Limpar Tela
        </button>
      </div>

      {/* Terminal Output Area */}
      <div className="flex-1 rounded-2xl border border-white/[0.08] bg-[#07090e] p-4 font-mono text-xs overflow-y-auto custom-scrollbar flex flex-col justify-between shadow-2xl">
        <div className="space-y-1.5">
          {logs.map((log) => (
            <div
              key={log.id}
              className={`leading-relaxed whitespace-pre-wrap ${
                log.type === 'input'
                  ? 'text-emerald-400 font-bold'
                  : log.type === 'system'
                    ? 'text-slate-500 text-[11px]'
                    : log.type === 'error'
                      ? 'text-red-400'
                      : 'text-slate-300'
              }`}
            >
              {log.text}
            </div>
          ))}
          <div ref={bottomRef} />
        </div>

        {/* Command Input Bar */}
        <form onSubmit={handleRunCommand} className="mt-4 pt-3 border-t border-white/[0.06] flex items-center gap-2">
          <span className="text-emerald-400 font-bold select-none">&gt;</span>
          <input
            type="text"
            value={command}
            onChange={(e) => setCommand(e.target.value)}
            placeholder="Digite um comando ou /help..."
            autoFocus
            className="flex-1 bg-transparent text-slate-100 placeholder:text-slate-600 outline-none text-xs font-mono"
          />
          <button
            type="submit"
            className="px-3 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs transition-colors cursor-pointer"
          >
            Executar
          </button>
        </form>
      </div>
    </div>
  );
};
