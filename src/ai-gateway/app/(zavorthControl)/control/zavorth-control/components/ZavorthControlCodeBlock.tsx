import React, { useState } from 'react';
import { IconFileText, IconCopy, IconCheck, IconX, IconPlayerPlay, IconLoader2 } from '@tabler/icons-react';
import { clientLogger } from '@/shared/utils/clientLogger';

export interface ZavorthControlCodeBlockProps {
  code: string;
  language?: string;
  filename?: string;
  fileName?: string;
  collapsible?: boolean;
  defaultCollapsed?: boolean;
  showLineNumbers?: boolean;
  allowExecution?: boolean;
  onCopy?: (code: string) => void;
  onRunInTerminal?: (code: string, language?: string) => Promise<{ stdout?: string; stderr?: string; exitCode?: number } | void> | void;
  onExecute?: (code: string, language: string) => void;
  runStatus?: 'idle' | 'running' | 'success' | 'failed' | 'error';
  executionStatus?: 'idle' | 'running' | 'success' | 'failed' | 'error';
  executionOutput?: string | null;
}

export function ZavorthControlCodeBlock({
  code = '',
  language = 'text',
  filename,
  fileName,
  collapsible = false,
  defaultCollapsed = false,
  showLineNumbers = true,
  allowExecution = true,
  onCopy,
  onRunInTerminal,
  onExecute,
  runStatus,
  executionStatus,
  executionOutput,
}: ZavorthControlCodeBlockProps) {
  const [copied, setCopied] = useState(false);
  const [isCollapsed, setIsCollapsed] = useState(collapsible ? defaultCollapsed : false);
  const [localRunStatus, setLocalRunStatus] = useState<'idle' | 'running' | 'success' | 'failed'>('idle');
  const [localOutput, setLocalOutput] = useState<string | null>(null);

  const displayFilename = filename || fileName;
  const normalizedLanguage = (language || 'text').toLowerCase().trim();
  const currentStatus = runStatus || executionStatus || localRunStatus;
  const currentOutput = executionOutput !== undefined ? executionOutput : localOutput;
  const lines = code ? code.split(/\r?\n/) : [''];

  const handleCopy = async () => {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(code);
      } else if (typeof document !== 'undefined') {
        const textArea = document.createElement('textarea');
        textArea.value = code;
        textArea.style.position = 'fixed';
        textArea.style.left = '-9999px';
        document.body.appendChild(textArea);
        textArea.focus();
        textArea.select();
        document.execCommand('copy');
        document.body.removeChild(textArea);
      }
      setCopied(true);
      onCopy?.(code);
      setTimeout(() => {
        setCopied(false);
      }, 2000);
    } catch (err) {
      clientLogger.error('[ZavorthControlCodeBlock] Failed to copy code to clipboard:', err);
    }
  };

  const handleRun = async () => {
    if (currentStatus === 'running') return;
    setLocalRunStatus('running');
    setLocalOutput(null);

    try {
      if (onRunInTerminal) {
        const result = await onRunInTerminal(code, normalizedLanguage);
        if (result && typeof result === 'object') {
          const isError = typeof result.exitCode === 'number' && result.exitCode !== 0;
          setLocalRunStatus(isError ? 'failed' : 'success');
          const outputText = [result.stdout, result.stderr].filter(Boolean).join('\n');
          if (outputText) {
            setLocalOutput(outputText);
          }
        } else {
          setLocalRunStatus('success');
        }
      } else if (onExecute) {
        onExecute(code, normalizedLanguage);
        setLocalRunStatus('success');
      } else {
        setLocalRunStatus('success');
      }
    } catch (err) {
      setLocalRunStatus('failed');
      const errorMessage = err instanceof Error ? err.message : String(err);
      setLocalOutput(`Error: ${errorMessage}`);
    }
  };

  const isExecutable = allowExecution && (Boolean(onRunInTerminal) || Boolean(onExecute) || ['bash', 'sh', 'shell', 'zsh', 'ps1', 'powershell', 'cmd', 'python', 'py', 'javascript', 'js', 'typescript', 'ts', 'node'].includes(normalizedLanguage));

  return (
    <div
      className={`zv-code-block ${isCollapsed ? 'zv-code-block--collapsed' : 'zv-code-block--expanded'}`}
      data-testid="zv-code-block"
      data-language={normalizedLanguage}
      data-collapsed={isCollapsed}
    >
      {/* IconCode Block Header */}
      <header className="zv-code-block__header">
        <div className="zv-code-block__meta">
          {collapsible ? (
            <button
              type="button"
              className="zv-code-block__collapse-toggle"
              onClick={() => setIsCollapsed(!isCollapsed)}
              aria-label={isCollapsed ? 'Expand code block' : 'Collapse code block'}
              title={isCollapsed ? 'Expand code block' : 'Collapse code block'}
            >
              {isCollapsed ? '▶' : '▼'}
            </button>
          ) : null}

          {displayFilename ? (
            <span className="zv-code-block__filename" title={displayFilename}>
              <IconFileText className="zv-code-block__filename-icon" />
              {displayFilename}
            </span>
          ) : null}

          <span className={`zv-code-badge zv-code-badge--${normalizedLanguage}`}>
            {normalizedLanguage.toUpperCase()}
          </span>

          <span className="zv-code-block__line-count">
            {lines.length} {lines.length === 1 ? 'line' : 'lines'}
          </span>
        </div>

        <div className="zv-code-block__actions">
          {isExecutable ? (
            <button
              type="button"
              className={`zv-btn zv-btn--xs zv-code-run-btn ${
                currentStatus === 'running'
                  ? 'zv-btn--warning zv-code-run-btn--running'
                  : currentStatus === 'success'
                  ? 'zv-btn--success zv-code-run-btn--success'
                  : currentStatus === 'failed' || currentStatus === 'error'
                  ? 'zv-btn--danger zv-code-run-btn--failed'
                  : 'zv-btn--secondary'
              }`}
              onClick={handleRun}
              disabled={currentStatus === 'running'}
              title="Run code in terminal"
            >
              {currentStatus === 'running' ? (
                <>
                  <IconLoader2 size={13} className="zv-code-run-btn__icon" />
                  Running…
                </>
              ) : currentStatus === 'success' ? (
                <>
                  <IconCheck size={13} className="zv-code-run-btn__icon" />
                  Succeeded
                </>
              ) : currentStatus === 'failed' || currentStatus === 'error' ? (
                <>
                  <IconX size={13} className="zv-code-run-btn__icon" />
                  Failed
                </>
              ) : (
                <>
                  <IconPlayerPlay size={13} className="zv-code-run-btn__icon" />
                  Run in Terminal
                </>
              )}
            </button>
          ) : null}

          <button
            type="button"
            className={`zv-btn zv-btn--xs zv-btn--ghost zv-code-copy-btn ${copied ? 'zv-code-copy-btn--copied' : ''}`}
            onClick={handleCopy}
            title={copied ? 'Copied to clipboard' : 'Copy code to clipboard'}
          >
            {copied ? (
              <>
                <IconCheck className="zv-code-copy-btn__icon" />
                Copied!
              </>
            ) : (
              <>
                <IconCopy className="zv-code-copy-btn__icon" />
                Copy
              </>
            )}
          </button>
        </div>
      </header>

      {/* IconCode Block Content */}
      {!isCollapsed ? (
        <div className="zv-code-block__body">
          <div className="zv-code-container">
            {showLineNumbers ? (
              <div className="zv-code-gutter" aria-hidden="true">
                {lines.map((_, index) => (
                  <span key={index} className="zv-code-line-number">
                    {index + 1}
                  </span>
                ))}
              </div>
            ) : null}

            <pre className="zv-code-content">
              <code className={`language-${normalizedLanguage}`}>
                {lines.map((line, idx) => (
                  <div key={idx} className="zv-code-line">
                    {line || ' '}
                  </div>
                ))}
              </code>
            </pre>
          </div>

          {/* Execution Output Tray */}
          {currentOutput ? (
            <div className={`zv-code-execution-tray zv-code-execution-tray--${currentStatus}`}>
              <div className="zv-code-execution-tray__header">
                <strong>IconTerminal Output</strong>
                <span className={`zv-status-tag zv-status-tag--${currentStatus}`}>{currentStatus}</span>
              </div>
              <pre className="zv-code-execution-tray__content">
                <code>{currentOutput}</code>
              </pre>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
