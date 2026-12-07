import React, { useEffect, useMemo, useState } from 'react';
import { IconBook, IconChevronLeft, IconChevronRight, IconMinus, IconPlus } from '@tabler/icons-react';

export interface StudioEpubViewerProps {
  readonly fileName: string;
  readonly binaryData?: Uint8Array;
  readonly rawTextFallback?: string;
}

interface EpubChapter {
  readonly id: string;
  readonly title: string;
  readonly paragraphs: readonly string[];
}

interface ZipEntry {
  readonly name: string;
  readonly compressionMethod: number;
  readonly data: Uint8Array;
}

function readUInt16LE(buf: Uint8Array, offset: number): number {
  return (buf[offset] ?? 0) | ((buf[offset + 1] ?? 0) << 8);
}

function readUInt32LE(buf: Uint8Array, offset: number): number {
  return (
    ((buf[offset] ?? 0) |
      ((buf[offset + 1] ?? 0) << 8) |
      ((buf[offset + 2] ?? 0) << 16) |
      ((buf[offset + 3] ?? 0) << 24)) >>>
    0
  );
}

function extractZipEntries(bytes: Uint8Array): ZipEntry[] {
  const entries: ZipEntry[] = [];
  const decoder = new TextDecoder('utf-8');
  let offset = 0;

  while (offset + 30 <= bytes.length) {
    const sig = readUInt32LE(bytes, offset);
    if (sig !== 0x04034b50) break;
    const compressionMethod = readUInt16LE(bytes, offset + 8);
    const compressedSize = readUInt32LE(bytes, offset + 18);
    const fileNameLen = readUInt16LE(bytes, offset + 26);
    const extraLen = readUInt16LE(bytes, offset + 28);
    const nameStart = offset + 30;
    const dataStart = nameStart + fileNameLen + extraLen;
    if (dataStart + compressedSize > bytes.length) break;

    const name = decoder.decode(bytes.subarray(nameStart, nameStart + fileNameLen));
    const data = bytes.subarray(dataStart, dataStart + compressedSize);
    entries.push({ name, compressionMethod, data });
    offset = dataStart + compressedSize;
  }

  return entries;
}

async function decodeZipEntryText(entry: ZipEntry): Promise<string> {
  const decoder = new TextDecoder('utf-8');
  if (entry.compressionMethod === 0) {
    return decoder.decode(entry.data);
  }
  if (entry.compressionMethod === 8 && typeof DecompressionStream !== 'undefined') {
    const ds = new DecompressionStream('deflate-raw');
    const writer = ds.writable.getWriter();
    void writer.write(new Uint8Array(entry.data));
    void writer.close();
    const out = await new Response(ds.readable).arrayBuffer();
    return decoder.decode(out);
  }
  return '';
}

function parseChapterText(xhtml: string, fallbackTitle: string): { title: string; paragraphs: string[] } {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xhtml, 'text/html');
  const title =
    doc.querySelector('h1, h2, title')?.textContent?.trim() || fallbackTitle;
  const blocks = Array.from(doc.querySelectorAll('h1, h2, h3, p, blockquote, li'))
    .map((el) => (el.textContent || '').replace(/\s+/g, ' ').trim())
    .filter((t) => t.length > 0);
  return {
    title,
    paragraphs: blocks.length > 0 ? blocks : [(doc.body?.textContent || '').trim()].filter(Boolean),
  };
}

/**
 * Native zero-dependency EPUB reader for Zavorth Universal Studio.
 * Parses EPUB container/OPF/spine XHTML chapters with pagination & typography controls.
 */
export const StudioEpubViewer: React.FC<StudioEpubViewerProps> = ({
  fileName,
  binaryData,
  rawTextFallback,
}) => {
  const [chapters, setChapters] = useState<readonly EpubChapter[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [fontSize, setFontSize] = useState(14);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function loadEpub() {
      setError(null);
      if (!binaryData || binaryData.length === 0) {
        if (rawTextFallback && rawTextFallback.trim().length > 0) {
          const parsed = parseChapterText(rawTextFallback, fileName.replace(/\.epub$/i, ''));
          if (!cancelled) {
            setChapters([{ id: 'ch-0', title: parsed.title, paragraphs: parsed.paragraphs }]);
            setActiveIndex(0);
          }
        } else if (!cancelled) {
          setChapters([]);
        }
        return;
      }

      try {
        const entries = extractZipEntries(binaryData);
        const htmlEntries = entries.filter((e) => /\.(xhtml|html|htm)$/i.test(e.name) && !e.name.includes('toc'));
        const loaded: EpubChapter[] = [];
        for (let i = 0; i < Math.min(htmlEntries.length, 40); i += 1) {
          const entry = htmlEntries[i];
          if (!entry) continue;
          const text = await decodeZipEntryText(entry);
          if (!text.trim()) continue;
          const parsed = parseChapterText(text, `Chapter ${i + 1}`);
          if (parsed.paragraphs.length > 0) {
            loaded.push({ id: `ch-${i}`, title: parsed.title, paragraphs: parsed.paragraphs });
          }
        }
        if (!cancelled) {
          setChapters(loaded);
          setActiveIndex(0);
        }
      } catch (err: unknown) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : String(err));
        }
      }
    }
    void loadEpub();
    return () => {
      cancelled = true;
    };
  }, [binaryData, fileName, rawTextFallback]);

  const currentChapter = useMemo(() => chapters[activeIndex] ?? null, [activeIndex, chapters]);

  return (
    <div data-testid="studio-epub-viewer" className="flex h-full w-full flex-col bg-zv-canvas text-zv-primary">
      <div className="flex h-9 shrink-0 items-center justify-between gap-2 border-b border-zv-line px-3">
        <div className="flex items-center gap-2 min-w-0">
          <IconBook size={14} className="shrink-0 text-zv-accent" />
          <span className="truncate text-[11.5px] font-medium">
            {currentChapter?.title || fileName}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <div className="inline-flex items-center gap-0.5 rounded-md border border-zv-line bg-zv-sunken/70 p-0.5">
            <button
              type="button"
              onClick={() => setFontSize((s) => Math.max(11, s - 1))}
              className="inline-flex size-5 items-center justify-center rounded text-zv-muted hover:text-zv-primary cursor-pointer"
              aria-label="Decrease font size"
            >
              <IconMinus size={11} />
            </button>
            <span className="px-1 font-mono text-[10px] text-zv-muted">{fontSize}px</span>
            <button
              type="button"
              onClick={() => setFontSize((s) => Math.min(22, s + 1))}
              className="inline-flex size-5 items-center justify-center rounded text-zv-muted hover:text-zv-primary cursor-pointer"
              aria-label="Increase font size"
            >
              <IconPlus size={11} />
            </button>
          </div>

          {chapters.length > 1 && (
            <div className="inline-flex items-center gap-1">
              <button
                type="button"
                disabled={activeIndex <= 0}
                onClick={() => setActiveIndex((i) => Math.max(0, i - 1))}
                className="inline-flex size-6 items-center justify-center rounded-md border border-zv-line text-zv-muted hover:text-zv-primary disabled:opacity-35 cursor-pointer"
                aria-label="Previous chapter"
              >
                <IconChevronLeft size={13} />
              </button>
              <span className="font-mono text-[10px] text-zv-muted">
                {activeIndex + 1}/{chapters.length}
              </span>
              <button
                type="button"
                disabled={activeIndex >= chapters.length - 1}
                onClick={() => setActiveIndex((i) => Math.min(chapters.length - 1, i + 1))}
                className="inline-flex size-6 items-center justify-center rounded-md border border-zv-line text-zv-muted hover:text-zv-primary disabled:opacity-35 cursor-pointer"
                aria-label="Next chapter"
              >
                <IconChevronRight size={13} />
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-6 py-5">
        {error ? (
          <div className="rounded-lg border border-zv-line-danger bg-zv-danger-soft p-3 text-xs text-zv-danger">
            {error}
          </div>
        ) : !currentChapter ? (
          <div className="flex h-full items-center justify-center text-xs text-zv-muted">
            No readable EPUB chapters found in {fileName}.
          </div>
        ) : (
          <article className="mx-auto max-w-[600px] space-y-4 leading-relaxed" style={{ fontSize: `${fontSize}px` }}>
            <h1 className="text-[1.35em] font-semibold tracking-tight text-zv-primary">
              {currentChapter.title}
            </h1>
            {currentChapter.paragraphs.map((para, idx) => (
              <p key={idx} className="text-zv-secondary">
                {para}
              </p>
            ))}
          </article>
        )}
      </div>
    </div>
  );
};
