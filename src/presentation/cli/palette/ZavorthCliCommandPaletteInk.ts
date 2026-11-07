import type { ZavorthPaletteEntry, ZavorthPaletteQueryResult } from './ZavorthPaletteEntry.js';
import { searchPalette } from './ZavorthCliCommandPaletteService.js';

type InkModule = typeof import('ink');
type InkKey = import('ink').Key;

export type ZavorthCommandPaletteInkProps = {
  ink: InkModule;
  onSelect: (entry: ZavorthPaletteEntry) => void;
  onClose: () => void;
  maxVisible?: number;
};

const COLORS = {
  brand: '#00e88f',
  selected: '#00e88f',
  text: '#f4fbf8',
  muted: '#7c8a96',
  dim: '#4f5f68',
  category: '#38bdf8',
  empty: '#fbbf24',
};

export function createCommandPaletteComponent(
  ink: InkModule,
  react: typeof import('react'),
): (props: ZavorthCommandPaletteInkProps) => import('react').ReactElement {
  const { Box, Text, useInput } = ink;
  const { useState, useEffect, useMemo } = react;

  return function ZavorthCommandPalette(props: ZavorthCommandPaletteInkProps) {
    const { onSelect, onClose, maxVisible = 8 } = props;
    const [query, setQuery] = useState('');
    const [selected, setSelected] = useState(0);
    const [results, setResults] = useState<ZavorthPaletteQueryResult[]>(() => searchPalette(''));

    useEffect(() => {
      setResults(searchPalette(query, 50));
      setSelected(0);
    }, [query]);

    const visible = useMemo(() => results.slice(0, maxVisible), [results, maxVisible]);

    useInput((input: string, key: InkKey) => {
      if (key.escape) {
        onClose();
        return;
      }
      if (key.upArrow) {
        setSelected((i) => Math.max(0, i - 1));
        return;
      }
      if (key.downArrow) {
        setSelected((i) => Math.min(visible.length - 1, i + 1));
        return;
      }
      if (key.return) {
        if (visible[selected]) {
          onSelect(visible[selected].entry);
        }
        return;
      }
      if (key.backspace || key.delete) {
        setQuery((q) => q.slice(0, Math.max(0, q.length - 1)));
        return;
      }
      if (key.ctrl && (input === 'c' || input === 'k')) {
        onClose();
        return;
      }
      if (input && !key.ctrl && !key.meta) {
        setQuery((q) => q + input);
      }
    });

    let lastCategory = '';
    const rows = visible.flatMap((result, index) => {
      const entry = result.entry;
      const isSelected = index === selected;
      const showCategory = entry.category !== lastCategory;
      lastCategory = entry.category;
      const row = react.createElement(
        Text,
        {
          key: entry.id,
          color: isSelected ? COLORS.selected : COLORS.text,
          bold: isSelected,
        },
        `${isSelected ? '❯' : ' '} ${entry.command.padEnd(24)} ${entry.title}`,
      );
      if (!showCategory) return [row];
      return [
        react.createElement(Text, { key: `cat-${entry.id}`, color: COLORS.category }, `── ${entry.category}`),
        row,
      ];
    });

    if (visible.length === 0) {
      rows.push(react.createElement(Text, { key: 'empty', color: COLORS.empty }, 'No matching commands'));
    }

    return react.createElement(
      Box,
      { flexDirection: 'column', borderStyle: 'round', borderColor: COLORS.brand, paddingX: 1, marginTop: 1 },
      react.createElement(Text, { color: COLORS.brand, bold: true }, `Command Palette  (${results.length} shown)`),
      react.createElement(Text, { color: COLORS.muted }, `> ${query}${query.length === 0 ? ' type to search...' : ''}`),
      ...rows,
      react.createElement(Text, { color: COLORS.dim }, '↑↓ navigate · Enter select · Esc close'),
    );
  };
}

export type { InkModule, InkKey };