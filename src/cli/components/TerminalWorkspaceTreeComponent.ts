import { createElement } from 'react';
import { flattenWorkspaceTree, type WorkspaceTreeSnapshot } from './TerminalWorkspaceTree.js';

type InkModule = typeof import('ink');

export interface WorkspaceTreePanelProps {
  readonly ink: InkModule;
  readonly snapshot: WorkspaceTreeSnapshot | null;
  readonly selectedIndex: number;
  readonly focused: boolean;
  readonly loading: boolean;
}

function badgeColor(badge: string): string | undefined {
  switch (badge) {
    case 'M':
      return 'yellow';
    case 'A':
      return 'green';
    case 'D':
      return 'red';
    case '?':
      return 'gray';
    default:
      return undefined;
  }
}

/** Ink file-tree panel. Rendered beside the composer when toggled with Ctrl+T. */
export function TerminalWorkspaceTreePanel(props: WorkspaceTreePanelProps) {
  const { ink, snapshot, selectedIndex, focused, loading } = props;
  const { Box, Text } = ink;
  if (loading) {
    return createElement(Box, { flexDirection: 'column', borderStyle: 'round', borderColor: 'gray', paddingX: 1 }, [
      createElement(Text, { key: 'loading', color: 'gray' }, 'Scanning workspace…'),
    ]);
  }
  if (!snapshot) return null;
  const flat = flattenWorkspaceTree(snapshot.nodes).slice(0, 30);
  return createElement(Box, {
    flexDirection: 'column',
    borderStyle: 'round',
    borderColor: focused ? 'green' : 'gray',
    paddingX: 1,
    marginTop: 1,
  }, [
    createElement(Text, { key: 'title', color: focused ? 'green' : 'gray' }, `Workspace  ${snapshot.root}`),
    ...flat.map((node, index) => {
      const selected = index === selectedIndex;
      const indent = '  '.repeat(node.depth);
      const icon = node.directory ? '▸' : '·';
      const color = selected ? 'green' : badgeColor(node.badge);
      return createElement(Text, { key: `${node.relativePath}-${index}`, color, bold: selected }, [
        `${selected ? '▶' : ' '} ${indent}${icon} ${node.name}`,
        node.badge === ' ' ? '' : ` [${node.badge}]`,
      ].join(''));
    }),
    ...(snapshot.truncated ? [createElement(Text, { key: 'truncated', color: 'gray' }, `… truncated at ${snapshot.totalFiles} entries`)] : []),
    createElement(Text, { key: 'keys', color: 'gray' }, 'Up/Down move · Enter inserts path · o editor cmd · Esc close'),
  ]);
}
