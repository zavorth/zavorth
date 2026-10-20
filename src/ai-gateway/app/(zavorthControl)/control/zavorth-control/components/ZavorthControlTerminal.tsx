import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Terminal as TerminalIcon, RotateCcw, Trash2, Check, Copy } from 'lucide-react';

export interface AnsiSpan {
  text: string;
  color?: string;
  bgColor?: string;
  bold?: boolean;
  dim?: boolean;
  underline?: boolean;
}

const ANSI_COLOR_MAP: Record<number, string> = {
  30: '#1e293b', // Black
  31: '#ef4444', // Red
  32: '#22c55e', // Green
  33: '#eab308', // Yellow
  34: '#3b82f6', // Blue
  35: '#a855f7', // Magenta
  36: '#06b6d4', // Cyan
  37: '#f8fafc', // White
  90: '#64748b', // Bright Black (Gray)
  91: '#f87171', // Bright Red
  92: '#4ade80', // Bright Green
  93: '#facc15', // Bright Yellow
  94: '#60a5fa', // Bright Blue
  95: '#c084fc', // Bright Magenta
  96: '#38bdf8', // Bright Cyan
  97: '#ffffff', // Bright White
};

const ANSI_BG_MAP: Record<number, string> = {
  40: '#0f172a',
  41: '#7f1d1d',
  42: '#14532d',
  43: '#713f12',
  44: '#1e3a8a',
  45: '#581c87',
  46: '#164e63',
  47: '#e2e8f0',
  100: '#334155',
};

/**
 * Lightweight and deterministic ANSI escape code tokenizer.
 * Converts raw terminal output strings into formatted styled spans.
 */
export function parseAnsiToSpans(raw: string): AnsiSpan[] {
  if (!raw) return [];
  const spans: AnsiSpan[] = [];
  const ansiRegex = /\x1b\[([0-9;]*)m/g;

  let currentColor: string | undefined;
  let currentBg: string | undefined;
  let isBold = false;
  let isDim = false;
  let isUnderline = false;
  let lastIndex = 0;

  let match: RegExpExecArray | null;
  while ((match = ansiRegex.exec(raw)) !== null) {
    const textChunk = raw.slice(lastIndex, match.index);
    if (textChunk.length > 0) {
      spans.push({
        text: textChunk,
        color: currentColor,
        bgColor: currentBg,
        bold: isBold,
        dim: isDim,
        underline: isUnderline,
      });
    }

    const codes = match[1] ? match[1].split(';').map(Number) : [0];
    for (const code of codes) {
      if (code === 0) {
        currentColor = undefined;
        currentBg = undefined;
        isBold = false;
        isDim = false;
        isUnderline = false;
      } else if (code === 1) {
        isBold = true;
      } else if (code === 2) {
        isDim = true;
      } else if (code === 4) {
        isUnderline = true;
      } else if (ANSI_COLOR_MAP[code]) {
        currentColor = ANSI_COLOR_MAP[code];
      } else if (ANSI_BG_MAP[code]) {
        currentBg = ANSI_BG_MAP[code];
      }
    }

    lastIndex = ansiRegex.lastIndex;
  }

  if (lastIndex < raw.length) {
    spans.push({
      text: raw.slice(lastIndex),
      color: currentColor,
      bgColor: currentBg,
      bold: isBold,
      dim: isDim,
      underline: isUnderline,
    });
  }

  return spans;
}

export interface ZavorthControlTerminalProps {
  sessionId?: string;
  title?: string;
  height?: string | number;
  initialCwd?: string;
  onExecuteCode?: (code: string) => void;
  className?: string;
  /** Callback triggered when a non-zero exit code is detected and the user clicks [Fix error with Zavorth]. */
  onFixError?: (diagnostic: { exitCode: number; terminalOutput: string }) => void;
}

export function ZavorthControlTerminal({
  sessionId = 'terminal_operator_default',
  title = 'Interactive PTY Terminal',
  height = '100%',
  initialCwd,
  className = '',
  onFixError,
}: ZavorthControlTerminalProps) {
  const [outputChunks, setOutputChunks] = useState<string[]>([]);
  const [connectionStatus, setConnectionStatus] = useState<'connecting' | 'connected' | 'disconnected'>('connecting');
  const [shellName, setShellName] = useState<string>('Shell');
  const [currentCwd, setCurrentCwd] = useState<string>(initialCwd || '~/zavorth');
  const [copied, setCopied] = useState<boolean>(false);
  const [inputBuffer, setInputBuffer] = useState<string>('');
  const [lastExitCode, setLastExitCode] = useState<number | null>(null);

  const terminalBodyRef = useRef<HTMLDivElement>(null);
  const hiddenInputRef = useRef<HTMLInputElement>(null);
  const lastSeqRef = useRef<number>(0);
  const abortControllerRef = useRef<AbortController | null>(null);

  // Auto-scroll on new output
  useEffect(() => {
    if (terminalBodyRef.current) {
      terminalBodyRef.current.scrollTop = terminalBodyRef.current.scrollHeight;
    }
  }, [outputChunks, inputBuffer]);

  const sendTerminalInput = useCallback(
    async (data: string) => {
      try {
        await fetch('/api/system/terminal/input', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sessionId, data }),
        });
      } catch {
        // network error handled via status
      }
    },
    [sessionId]
  );

  const connectSseStream = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    const controller = new AbortController();
    abortControllerRef.current = controller;
    setConnectionStatus('connecting');

    const streamUrl = `/api/system/terminal/stream?sessionId=${encodeURIComponent(sessionId)}&afterSeq=${lastSeqRef.current}`;

    fetch(streamUrl, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok || !response.body) {
          setConnectionStatus('disconnected');
          return;
        }

        setConnectionStatus('connected');
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n\n');
          buffer = lines.pop() || '';

          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed.startsWith('data: ')) continue;
            try {
              const eventData = JSON.parse(trimmed.slice(6));
              if (eventData.type === 'session_info') {
                if (eventData.shell) setShellName(eventData.shell);
                if (eventData.cwd) setCurrentCwd(eventData.cwd);
              } else if (eventData.type === 'output' && typeof eventData.chunk === 'string') {
                if (typeof eventData.seq === 'number') {
                  lastSeqRef.current = Math.max(lastSeqRef.current, eventData.seq);
                }
                setOutputChunks((prev) => [...prev, eventData.chunk]);
                const exitMatch = eventData.chunk.match(/(?:Process exited with code|Command failed with exit code|exit code:?)\s+(\d+)/i);
                if (exitMatch) {
                  const code = parseInt(exitMatch[1], 10);
                  if (!isNaN(code) && code !== 0) {
                    setLastExitCode(code);
                  }
                }
              } else if (eventData.type === 'exit') {
                const code = typeof eventData.exitCode === 'number' ? eventData.exitCode : 1;
                setLastExitCode(code);
              }
            } catch {
              // ignore malformed lines
            }
          }
        }
        setConnectionStatus('disconnected');
      })
      .catch((err) => {
        if (err.name !== 'AbortError') {
          setConnectionStatus('disconnected');
        }
      });
  }, [sessionId]);

  useEffect(() => {
    connectSseStream();
    return () => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, [connectSseStream]);

  const handleClear = () => {
    setOutputChunks([]);
  };

  const handleRestart = async () => {
    try {
      setLastExitCode(null);
      await fetch('/api/system/terminal/input', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId, action: 'terminate' }),
      });
      lastSeqRef.current = 0;
      setOutputChunks([]);
      connectSseStream();
    } catch {
      // ignore
    }
  };

  const handleCopy = () => {
    const text = outputChunks.join('');
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      setLastExitCode(null);
      void sendTerminalInput(`${inputBuffer}\r\n`);
      setInputBuffer('');
    } else if (e.key === 'Backspace') {
      e.preventDefault();
      if (inputBuffer.length > 0) {
        setInputBuffer((prev) => prev.slice(0, -1));
        void sendTerminalInput('\b \b');
      }
    } else if (e.key === 'Tab') {
      e.preventDefault();
      void sendTerminalInput('\t');
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      void sendTerminalInput('\x1b[A');
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      void sendTerminalInput('\x1b[B');
    } else if (e.ctrlKey && e.key === 'c') {
      e.preventDefault();
      void sendTerminalInput('\x03');
      setInputBuffer('');
    } else if (e.ctrlKey && e.key === 'l') {
      e.preventDefault();
      handleClear();
    } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      setInputBuffer((prev) => prev + e.key);
      void sendTerminalInput(e.key);
    }
  };

  const fullText = outputChunks.join('');
  const spans = parseAnsiToSpans(fullText);

  return (
    <div
      className={`zv-terminal-container flex flex-col bg-[#090d16] text-[#e2e8f0] font-mono text-xs border border-border/40 rounded-lg overflow-hidden shadow-2xl ${className}`}
      style={{ height }}
      onClick={() => hiddenInputRef.current?.focus()}
      tabIndex={0}
      onKeyDown={handleKeyDown}
      role="region"
      aria-label="Interactive Terminal"
    >
      {/* Top Header Bar */}
      <header className="zv-terminal-header flex items-center justify-between px-3 py-2 bg-[#0d1424] border-b border-border/30 select-none">
        <div className="flex items-center gap-2">
          <TerminalIcon size={14} className="text-muted-foreground" strokeWidth={1.5} />
          <span className="font-semibold text-xs tracking-tight text-foreground/90">{title}</span>
          <span className="text-[11px] text-muted-foreground font-mono">({shellName})</span>
          <span className="text-[10px] text-muted-foreground/70 font-mono truncate max-w-[200px]">{currentCwd}</span>
        </div>

        <div className="flex items-center gap-3">
          {/* Failure Interceptor & Auto-Healing Action (SPEC-001 Section 8.2) */}
          {lastExitCode !== null && lastExitCode !== 0 && (
            <div className="flex items-center gap-1.5" data-testid="zv-terminal-failure-interceptor">
              <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-rose-500/20 text-rose-300 border border-rose-500/30">
                Process exited with code {lastExitCode}
              </span>
              {onFixError && (
                <button
                  type="button"
                  onClick={() => {
                    const cleanOutput = fullText
                      .replace(/\x1b\[[0-9;]*[a-zA-Z]/g, '')
                      .split('\n')
                      .slice(-50)
                      .join('\n');
                    onFixError({
                      exitCode: lastExitCode,
                      terminalOutput: cleanOutput,
                    });
                  }}
                  className="px-2.5 py-0.5 rounded text-[11px] font-medium bg-amber-500/20 text-amber-300 hover:bg-amber-500/30 border border-amber-500/40 transition-colors cursor-pointer flex items-center gap-1"
                  title="Send error to Zavorth for repair"
                  aria-label="Fix error with Zavorth"
                >
                  Fix error with Zavorth
                </button>
              )}
            </div>
          )}

          {/* Connection Status Indicator */}
          <div className="flex items-center gap-1.5 text-[11px] font-mono">
            <span
              className={`inline-block w-2 h-2 rounded-full ${
                connectionStatus === 'connected'
                  ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.6)]'
                  : connectionStatus === 'connecting'
                    ? 'bg-amber-400 animate-pulse'
                    : 'bg-rose-500'
              }`}
            />
            <span className="text-muted-foreground capitalize">{connectionStatus}</span>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={handleCopy}
              className="p-1 rounded hover:bg-white/5 text-muted-foreground hover:text-foreground transition-colors"
              title="Copy output"
              aria-label="Copy terminal output"
            >
              {copied ? <Check size={13} className="text-emerald-400" /> : <Copy size={13} />}
            </button>
            <button
              type="button"
              onClick={handleClear}
              className="p-1 rounded hover:bg-white/5 text-muted-foreground hover:text-foreground transition-colors"
              title="Clear terminal"
              aria-label="Clear terminal"
            >
              <Trash2 size={13} />
            </button>
            <button
              type="button"
              onClick={handleRestart}
              className="p-1 rounded hover:bg-white/5 text-muted-foreground hover:text-foreground transition-colors"
              title="Restart session"
              aria-label="Restart terminal session"
            >
              <RotateCcw size={13} />
            </button>
          </div>
        </div>
      </header>

      {/* Terminal Viewport */}
      <div
        ref={terminalBodyRef}
        className="zv-terminal-body flex-1 p-3 overflow-y-auto whitespace-pre-wrap break-all leading-relaxed select-text"
        style={{ minHeight: '180px' }}
      >
        {spans.length === 0 && connectionStatus === 'connecting' ? (
          <div className="text-muted-foreground/60 italic py-2">
            Spawning PTY session and attaching host shell...
          </div>
        ) : (
          spans.map((span, idx) => (
            <span
              key={idx}
              style={{
                color: span.color,
                backgroundColor: span.bgColor,
                fontWeight: span.bold ? 700 : 400,
                opacity: span.dim ? 0.6 : 1,
                textDecoration: span.underline ? 'underline' : 'none',
              }}
            >
              {span.text}
            </span>
          ))
        )}

        {/* Input Cursor Echo */}
        <span className="inline-flex items-center">
          <span className="text-sky-300 font-bold">{inputBuffer}</span>
          <span className="inline-block w-1.5 h-3.5 bg-foreground/90 ml-0.5 animate-pulse" />
        </span>
      </div>

      <input
        ref={hiddenInputRef}
        type="text"
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        readOnly
      />
    </div>
  );
}
