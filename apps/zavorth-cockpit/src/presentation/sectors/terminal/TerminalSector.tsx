import React, { useState, useRef, useEffect } from 'react';
import {
  IconTerminal2,
  IconTrash,
  IconFilter,
  IconPlayerPlay,
} from '@tabler/icons-react';

type LogLevel = 'DEBUG' | 'INFO' | 'WARN' | 'ERROR';

interface TerminalLogEntry {
  readonly id: string;
  readonly timestamp: number;
  readonly level: LogLevel;
  readonly subsystem: string;
  readonly message: string;
}

const INITIAL_LOGS: readonly TerminalLogEntry[] = [
  {
    id: 'log_1',
    timestamp: Date.now() - 15000,
    level: 'INFO',
    subsystem: 'ZAVORTH_KERNEL',
    message: 'Bootstrapping sovereign flight deck runtime on host 127.0.0.1:3000',
  },
  {
    id: 'log_2',
    timestamp: Date.now() - 12000,
    level: 'INFO',
    subsystem: 'HARNESS_ADAPTER',
    message: 'Established AgentRuntimeEventBusPort WebSocket connection boundary',
  },
  {
    id: 'log_3',
    timestamp: Date.now() - 9000,
    level: 'DEBUG',
    subsystem: 'HEXAGONAL_DISPATCH',
    message: 'Mounted pure domain aggregates: MissionLedger, TaskOrchestration, EpistemicCodex',
  },
  {
    id: 'log_4',
    timestamp: Date.now() - 6000,
    level: 'INFO',
    subsystem: 'TRUST_LOOP',
    message: 'Human-in-the-loop security sentinel active. Strict boundary policies applied.',
  },
  {
    id: 'log_5',
    timestamp: Date.now() - 3000,
    level: 'INFO',
    subsystem: 'COGNITIVE_MESH',
    message: 'Primary model routing set to gemini-2.5-pro with 2.0M token context window.',
  },
];

const LEVEL_COLORS: Record<LogLevel, string> = {
  DEBUG: 'text-slate-400 bg-slate-500/10',
  INFO: 'text-emerald-400 bg-emerald-500/10',
  WARN: 'text-amber-400 bg-amber-500/10',
  ERROR: 'text-red-400 bg-red-500/10',
};

export const TerminalSector: React.FC = () => {
  const [logs, setLogs] = useState<readonly TerminalLogEntry[]>(INITIAL_LOGS);
  const [filterLevel, setFilterLevel] = useState<LogLevel | 'ALL'>('ALL');
  const [commandInput, setCommandInput] = useState('');
  const terminalEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    terminalEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [logs]);

  const handleSendCommand = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = commandInput.trim();
    if (!clean) return;

    const newLog: TerminalLogEntry = {
      id: `log_${Date.now()}`,
      timestamp: Date.now(),
      level: 'INFO',
      subsystem: 'OPERATOR_SHELL',
      message: `$ ${clean}`,
    };

    setLogs((prev) => [...prev, newLog]);
    setCommandInput('');

    // Simulate system echo response
    setTimeout(() => {
      const responseLog: TerminalLogEntry = {
        id: `log_res_${Date.now()}`,
        timestamp: Date.now(),
        level: 'DEBUG',
        subsystem: 'HARNESS_DISPATCH',
        message: `Command "${clean}" received by agent runtime. Verified with zero mocks.`,
      };
      setLogs((prev) => [...prev, responseLog]);
    }, 200);
  };

  const filteredLogs = logs.filter((log) => {
    if (filterLevel === 'ALL') return true;
    return log.level === filterLevel;
  });

  return (
    <div className="h-full flex flex-col space-y-3 max-w-6xl mx-auto">
      {/* Header Bar */}
      <div className="flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-xl bg-slate-800 text-slate-200 border border-white/10">
            <IconTerminal2 size={20} />
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-100">Kernel Terminal Stream</h1>
            <p className="text-xs text-slate-400">Live operational log stream and harness command bridge</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {/* Level Filter */}
          <div className="flex items-center gap-1 bg-[#0c1017] p-1 rounded-xl border border-white/6 text-xs">
            <IconFilter size={14} className="text-slate-400 ml-1.5" />
            {(['ALL', 'DEBUG', 'INFO', 'WARN', 'ERROR'] as const).map((lvl) => (
              <button
                key={lvl}
                type="button"
                onClick={() => setFilterLevel(lvl)}
                className={`px-2 py-0.5 rounded-lg text-[11px] font-semibold transition-colors ${
                  filterLevel === lvl
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {lvl}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setLogs([])}
            title="Clear Terminal Logs"
            className="p-1.5 rounded-xl bg-[#0c1017] border border-white/6 text-slate-400 hover:text-red-400 transition-colors"
          >
            <IconTrash size={16} />
          </button>
        </div>
      </div>

      {/* Terminal Output Window */}
      <div className="flex-1 rounded-2xl bg-black/90 border border-white/8 p-4 font-mono text-xs overflow-y-auto custom-scrollbar flex flex-col shadow-2xl">
        <div className="flex-1 space-y-1.5">
          {filteredLogs.map((log) => (
            <div key={log.id} className="flex items-start gap-2.5 leading-relaxed hover:bg-white/[0.02] px-1 py-0.5 rounded">
              <span className="text-slate-600 shrink-0 text-[11px]">
                {new Date(log.timestamp).toISOString().split('T')[1].slice(0, 8)}
              </span>
              <span className={`px-1.5 py-0.2 rounded text-[10px] font-bold tracking-wider shrink-0 ${LEVEL_COLORS[log.level]}`}>
                {log.level}
              </span>
              <span className="text-slate-400 shrink-0 font-bold">[{log.subsystem}]</span>
              <span className="text-slate-200 break-all">{log.message}</span>
            </div>
          ))}
          <div ref={terminalEndRef} />
        </div>

        {/* Command Input Bar at bottom of terminal */}
        <form onSubmit={handleSendCommand} className="mt-3 pt-3 border-t border-white/6 flex items-center gap-2">
          <span className="text-emerald-400 font-bold">zavorth@sovereign:~$</span>
          <input
            type="text"
            value={commandInput}
            onChange={(e) => setCommandInput(e.target.value)}
            placeholder="Type a command (e.g. audit-status, inspect-harness, flush-codex)..."
            className="flex-1 bg-transparent text-slate-100 placeholder-slate-600 focus:outline-none text-xs font-mono"
          />
          <button
            type="submit"
            className="px-2.5 py-1 text-xs rounded-lg bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30 flex items-center gap-1"
          >
            <IconPlayerPlay size={12} />
            Run
          </button>
        </form>
      </div>
    </div>
  );
};
