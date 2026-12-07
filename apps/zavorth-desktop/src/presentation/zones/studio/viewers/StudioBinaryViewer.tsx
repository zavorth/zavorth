import React, { useMemo, useState } from 'react';
import { IconBinary, IconSearch } from '@tabler/icons-react';
import { useTranslator } from '@zavorth/ui';

export interface StudioBinaryViewerProps {
  readonly fileName: string;
  readonly content?: string | undefined;
  readonly binaryData?: Uint8Array | undefined;
}

interface HexRow {
  readonly offset: string;
  readonly hexParts: readonly string[];
  readonly asciiText: string;
}

export const StudioBinaryViewer: React.FC<StudioBinaryViewerProps> = ({
  fileName,
  content = '',
  binaryData,
}) => {
  const t = useTranslator();
  const [searchQuery, setSearchQuery] = useState<string>('');

  const bytes = useMemo<Uint8Array>(() => {
    if (binaryData && binaryData.length > 0) return binaryData;
    if (content) {
      return new TextEncoder().encode(content);
    }
    return new Uint8Array(0);
  }, [binaryData, content]);

  const rows = useMemo<readonly HexRow[]>(() => {
    const result: HexRow[] = [];
    const limit = Math.min(bytes.length, 4096);
    const needle = searchQuery.trim().toLowerCase();

    for (let i = 0; i < limit; i += 16) {
      const offsetHex = i.toString(16).padStart(8, '0');
      const hexParts: string[] = [];
      let ascii = '';

      for (let j = 0; j < 16; j++) {
        if (i + j < bytes.length) {
          const byte = bytes[i + j];
          hexParts.push(byte.toString(16).padStart(2, '0'));
          ascii += byte >= 32 && byte <= 126 ? String.fromCharCode(byte) : '·';
        } else {
          hexParts.push('  ');
          ascii += ' ';
        }
      }

      if (needle) {
        const hexStr = hexParts.join(' ').toLowerCase();
        if (
          !offsetHex.includes(needle) &&
          !hexStr.includes(needle) &&
          !ascii.toLowerCase().includes(needle)
        ) {
          continue;
        }
      }

      result.push({
        offset: offsetHex,
        hexParts,
        asciiText: ascii,
      });
    }

    return result;
  }, [bytes, searchQuery]);

  return (
    <div data-testid="studio-binary-viewer" className="flex-1 flex flex-col overflow-hidden bg-zv-code font-mono text-[11px] leading-5 select-text">
      <header className="h-8 px-3 bg-zv-canvas/80 border-b border-zv-line flex items-center justify-between text-zv-muted shrink-0 select-none">
        <div className="flex items-center gap-2">
          <IconBinary size={13} className="text-zv-accent" />
          <span className="font-semibold text-zv-primary truncate max-w-[200px]">{fileName}</span>
          <span className="text-zv-line">|</span>
          <span>{bytes.length.toLocaleString()} bytes</span>
          <span className="text-[10px] uppercase text-zv-accent bg-zv-sunken px-1.5 py-0.2 rounded border border-zv-line">
            HEX DUMP
          </span>
        </div>

        <div className="flex items-center gap-1 bg-zv-sunken px-2 py-0.5 rounded border border-zv-line">
          <IconSearch size={11} className="text-zv-muted" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t('studio.binary.searchPlaceholder')}
            className="bg-transparent border-none outline-none text-[10.5px] text-zv-primary w-28 focus:w-40 transition-all font-sans"
          />
        </div>
      </header>

      <div className="flex-1 overflow-auto p-4 scrollbar-thin">
        <div className="flex items-center text-zv-muted text-[10px] pb-2 border-b border-zv-line/40 mb-2 font-mono">
          <span className="w-20 shrink-0 text-zv-disabled">{t('studio.binary.offset')}</span>
          <span className="w-80 shrink-0 tracking-wider">00 01 02 03 04 05 06 07  08 09 0A 0B 0C 0D 0E 0F</span>
          <span className="ml-4 tracking-wider">{t('studio.binary.decodedText')}</span>
        </div>

        <div className="space-y-0.5">
          {rows.map((row) => (
            <div key={row.offset} className="flex items-center hover:bg-zv-hover/50 rounded py-0.2 px-1">
              <span className="w-20 shrink-0 text-zv-disabled">{row.offset}</span>
              <div className="w-80 shrink-0 flex items-center">
                {row.hexParts.slice(0, 8).map((h, idx) => (
                  <span key={idx} className="w-6 text-zv-secondary">
                    {h}
                  </span>
                ))}
                <span className="w-2 text-zv-line"> </span>
                {row.hexParts.slice(8, 16).map((h, idx) => (
                  <span key={idx} className="w-6 text-zv-secondary">
                    {h}
                  </span>
                ))}
              </div>
              <span className="ml-4 text-zv-primary tracking-wide">{row.asciiText}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
