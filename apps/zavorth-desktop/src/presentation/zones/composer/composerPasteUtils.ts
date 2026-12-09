/**
 * Extracts image or file blobs from a paste event across Windows, macOS,
 * Linux, and WSLg clipboards where `files` and `items` may diverge.
 */
export function extractClipboardFiles(clipboardData: DataTransfer): File[] {
  const collected: File[] = [];
  const seen = new Set<string>();

  const pushUnique = (file: File) => {
    const fingerprint = `${file.name}:${file.size}:${file.type}:${file.lastModified}`;
    if (seen.has(fingerprint)) return;
    seen.add(fingerprint);
    collected.push(file);
  };

  if (clipboardData.files && clipboardData.files.length > 0) {
    for (const file of Array.from(clipboardData.files)) {
      pushUnique(file);
    }
  }

  if (clipboardData.items && clipboardData.items.length > 0) {
    for (let i = 0; i < clipboardData.items.length; i += 1) {
      const item = clipboardData.items[i];
      if (item && item.kind === 'file') {
        const file = item.getAsFile();
        if (file) {
          pushUnique(file);
        }
      }
    }
  }

  return collected;
}
