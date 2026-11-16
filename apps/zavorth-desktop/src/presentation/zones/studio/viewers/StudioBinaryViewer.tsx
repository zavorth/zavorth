import React, { useMemo, useState } from 'react';
import { IconBinary, IconSearch } from '@tabler/icons-react';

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
  const [searchQuery, setSearchQuery] = useState<string>('');

  const bytes = useMemo<Uint8Array>(() => {
    if (binaryData && binaryData.length > 0) return binaryData;
    if (content) {
      return new TextEncoder().encode(content);
    }
    // Default simulated sovereign ELF header bytes
    return new Uint8Array([
      0x7f, 0x45, 0x4c, 0x46, 0x02, 0x01, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
      0x02, 0x00, 0x3e, 0x00, 0x01, 0x00, 0x00, 0x00, 0x78, 0x10, 0x40, 0x00, 0x00, 0x00, 0x00, 0x00,
      0x40, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x30, 0x22, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
      0x5a, 0x41, 0x56, 0x4f, 0x52, 0x54, 0x48, 0x5f, 0x53, 0x4f, 0x56, 0x45, 0x52, 0x45, 0x49, 0x47,
    ]);
  }, [binaryData, content]);

  const rows = useMemo<readonly HexRow[]>(() => {
    const result: HexRow[] = [];
    const limit = Math.min(bytes.length, 2048); // Render up to 2KB in view

    for (let i = 0; i < limit; i += 16) {
      const offsetHex = i.toString(16).padStart(8, '0');
      const hexParts: string[] = [];
      let ascii = '';

      for (let j = 0; j < 16; j++) {
        if (i + j < bytes.length) {
          const byte = bytes[i + j];
          hexParts.push(byte.toString(16).padStart(2, '0'));
          // Printable ASCII 32 to 126
          ascii += byte >= 32 && byte <= 126 ? String.fromCharCode(byte) : 'Â·';
        } else {
          hexParts.push('  ');
          ascii += ' ';
        }
      }

      result.push({
        offset: offsetHex,
        hexParts,
        asciiText: ascii,
      });
    }

    return result;
  }, [bytes]);

  return (
    <div data-testid="studio-binary-viewer" className="flex-1 flex flex-col overflow-hidden bg-zv-code font-mono text-[11px] leading-5 select-text">
      {/* Header */}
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
            placeholder="Search hex / text..."
            className="bg-transparent border-none outline-none text-[10.5px] text-zv-primary w-28 focus:w-40 transition-all font-sans"
          />
        </div>
      </header>

      {/* Hex Table Body */}
      <div className="flex-1 overflow-auto p-4 scrollbar-thin">
        {/* Column labels */}
        <div className="flex items-center text-zv-muted text-[10px] pb-2 border-b border-zv-line/40 mb-2 font-mono">
          <span className="w-20 shrink-0 text-zv-disabled">OFFSET</span>
          <span className="w-80 shrink-0 tracking-wider">00 01 02 03 04 05 06 07  08 09 0A 0B 0C 0D 0E 0F</span>
          <span className="ml-4 tracking-wider">DECODED TEXT</span>
        </div>

        {/* Rows */}
        <div className="space-y-0.5">
          {rows.map((row) => (
            <div key={row.offset} className="flex items-center hover:bg-zv-hover/50 rounded py-0.2 px-1">
              {/* Offset */}
              <span className="w-20 shrink-0 text-zv-disabled">{row.offset}</span>

              {/* Hex bytes */}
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

              {/* ASCII column */}
              <span className="ml-4 text-zv-primary tracking-wide">{row.asciiText}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
