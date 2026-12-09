import React, { useRef, useState } from 'react';
import { IconCheck, IconFileImport, IconUpload } from '@tabler/icons-react';
import { Badge, useTranslator } from '@zavorth/ui';
import { importConversationSession, setActiveSession } from '@/core/session/SessionBus';
import {
  parseExternalChatExport,
  type ImportedSessionPreview,
} from './SessionHistoryImporter';

export const SessionImportPanel: React.FC = () => {
  const t = useTranslator();
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [rawInput, setRawInput] = useState('');
  const [previews, setPreviews] = useState<readonly ImportedSessionPreview[]>([]);
  const [importedCount, setImportedCount] = useState<number>(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleAnalyze = (payload?: string): void => {
    const sourceText = payload ?? rawInput;
    const parsed = parseExternalChatExport(sourceText);
    if (parsed.length === 0) {
      setPreviews([]);
      setErrorMsg('No recognizable ChatGPT, Claude, or Codex conversations found.');
      return;
    }
    setErrorMsg(null);
    setPreviews(parsed);
  };

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>): void => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      setRawInput(content);
      handleAnalyze(content);
    };
    reader.readAsText(file);
  };

  const handleImportIntoWorkspace = (): void => {
    if (previews.length === 0) return;
    let lastSessionId: string | null = null;
    for (const item of previews) {
      const markdownTranscript = [
        `# ${item.title}`,
        '',
        ...item.turns.map(
          (turn) => `**${turn.role === 'user' ? 'User' : 'Assistant'}:** ${turn.content}`,
        ),
      ].join('\n\n');
      const createdId = importConversationSession(`${item.title}.md`, markdownTranscript);
      if (createdId) {
        lastSessionId = createdId;
      }
    }
    if (lastSessionId) {
      setActiveSession(lastSessionId);
    }
    setImportedCount(previews.length);
  };

  return (
    <div
      className="rounded-2xl border border-zv-line/60 bg-zv-raised/35 p-4 space-y-3"
      data-testid="session-import-panel"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <IconFileImport size={15} className="text-zv-accent" />
          <div>
            <h4 className="text-[13px] font-medium text-zv-primary">
              Import Conversation History
            </h4>
            <p className="text-[12px] text-zv-muted mt-0.5">
              Bring exported sessions from ChatGPT, Claude, or Codex JSONL directly into Zavorth.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          data-testid="session-import-upload-btn"
          className="inline-flex items-center gap-1.5 rounded-full border border-zv-line/70 bg-zv-surface/80 hover:bg-zv-hover px-3 py-1 text-[11.5px] font-medium text-zv-primary cursor-pointer"
        >
          <IconUpload size={12} />
          <span>Load .json / .jsonl</span>
        </button>
        <input
          ref={fileRef}
          type="file"
          accept=".json,.jsonl"
          onChange={handleFileChange}
          className="hidden"
        />
      </div>

      <textarea
        rows={3}
        value={rawInput}
        onChange={(e) => setRawInput(e.target.value)}
        placeholder="Paste exported ChatGPT conversations.json, Claude JSON, or Codex JSONL..."
        data-testid="session-import-textarea"
        className="w-full rounded-xl border border-zv-line/70 bg-zv-canvas px-3 py-2 font-mono text-[11px] text-zv-primary outline-none focus:border-zv-accent resize-y"
      />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-[11.5px]">
          {errorMsg && <span className="text-zv-danger">{errorMsg}</span>}
          {!errorMsg && importedCount > 0 && (
            <span className="inline-flex items-center gap-1 text-zv-success font-medium" data-testid="session-import-success">
              <IconCheck size={13} />
              Imported {importedCount} conversation(s) into Zavorth.
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={!rawInput.trim()}
            onClick={() => handleAnalyze()}
            data-testid="session-import-analyze-btn"
            className="rounded-full border border-zv-line/70 bg-zv-surface px-3 py-1 text-[11.5px] font-medium text-zv-primary hover:bg-zv-hover disabled:opacity-40 cursor-pointer"
          >
            {t('files.modePreview')}
          </button>
          <button
            type="button"
            disabled={previews.length === 0}
            onClick={handleImportIntoWorkspace}
            data-testid="session-import-commit-btn"
            className="rounded-full bg-zv-accent-solid px-3.5 py-1 text-[11.5px] font-medium text-zv-canvas hover:opacity-90 disabled:opacity-40 cursor-pointer"
          >
            Import ({previews.length})
          </button>
        </div>
      </div>

      {previews.length > 0 && (
        <div className="space-y-1.5 pt-2 border-t border-zv-line/50" data-testid="session-import-previews">
          {previews.slice(0, 6).map((item) => (
            <div
              key={item.id}
              className="flex items-center justify-between gap-2 rounded-xl border border-zv-line/50 bg-zv-sunken/50 px-3 py-2 text-[12px]"
            >
              <span className="font-medium text-zv-primary truncate">{item.title}</span>
              <div className="flex items-center gap-2 shrink-0">
                <Badge tone="accent">{item.source}</Badge>
                <span className="font-mono text-[11px] text-zv-muted">
                  {item.turns.length} msgs
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
