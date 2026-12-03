export interface ExportableMessage {
  readonly id: string;
  readonly role: string;
  readonly content: string;
  readonly timestamp?: number;
  readonly model?: string;
  readonly thinkingText?: string;
}

export function slugifyFilename(title: string): string {
  const normalized = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return normalized || 'zavorth-session';
}

export function formatSessionAsMarkdown(
  sessionTitle: string,
  messages: readonly ExportableMessage[],
): string {
  const exportedAt = new Date().toISOString();
  const lines: string[] = [
    `# ${sessionTitle || 'Zavorth Conversation'}`,
    '',
    `- **Exported**: ${exportedAt}`,
    `- **Messages**: ${messages.length}`,
    '',
    '---',
    '',
  ];

  for (const msg of messages) {
    const roleLabel = msg.role === 'user' ? 'User' : msg.role === 'assistant' ? 'Assistant' : msg.role;
    const timeStr = msg.timestamp ? new Date(msg.timestamp).toLocaleString() : '';
    const modelStr = msg.model ? ` · \`${msg.model}\`` : '';

    lines.push(`### ${roleLabel}${timeStr ? ` (${timeStr})` : ''}${modelStr}`);
    lines.push('');

    if (msg.thinkingText && msg.thinkingText.trim().length > 0) {
      lines.push('<details>');
      lines.push('<summary>Reasoning</summary>');
      lines.push('');
      lines.push(msg.thinkingText.trim());
      lines.push('');
      lines.push('</details>');
      lines.push('');
    }

    lines.push(msg.content || '');
    lines.push('');
    lines.push('---');
    lines.push('');
  }

  return lines.join('\n');
}

export function formatSessionAsJson(
  sessionTitle: string,
  sessionId: string,
  messages: readonly ExportableMessage[],
): string {
  return JSON.stringify(
    {
      schema: 'zavorth.session.export.v1',
      exportedAt: new Date().toISOString(),
      sessionId,
      title: sessionTitle || 'Zavorth Conversation',
      messageCount: messages.length,
      messages: messages.map((m) => ({
        id: m.id,
        role: m.role,
        content: m.content,
        timestamp: m.timestamp ?? null,
        model: m.model ?? null,
        thinkingText: m.thinkingText ?? null,
      })),
    },
    null,
    2,
  );
}

export function triggerFileDownload(filename: string, content: string, mimeType: string): void {
  if (typeof document === 'undefined' || typeof URL === 'undefined') return;
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
