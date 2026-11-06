import { createElement } from 'react';
import {
  flattenWorkspaceTree,
  type WorkspaceTreeNode,
  type WorkspaceTreeSnapshot,
} from './TerminalWorkspaceTree.js';

type InkModule = typeof import('ink');

export interface WorkspaceTreePanelProps {
  readonly ink: InkModule;
  readonly snapshot: WorkspaceTreeSnapshot | null;
  readonly selectedIndex: number;
  readonly focused: boolean;
  readonly loading: boolean;
  readonly filterQuery?: string;
  readonly filterFn?: (
    flat: readonly WorkspaceTreeNode[],
    query: string,
  ) => WorkspaceTreeNode[];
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
  const { ink, snapshot, selectedIndex, focused, loading, filterQuery = '', filterFn } = props;
  const { Box, Text } = ink;
  if (loading) {
    return createElement(Box, { flexDirection: 'column', borderStyle: 'round', borderColor: 'gray', paddingX: 1 }, [
      createElement(Text, { key: 'loading', color: 'gray' }, 'Scanning workspace…'),
    ]);
  }
  if (!snapshot) return null;
  const flatNodes = flattenWorkspaceTree(snapshot.nodes);
  const filtered = filterFn ? filterFn(flatNodes, filterQuery) : flatNodes;
  const flat = filtered.slice(0, 30);
  return createElement(Box, {
    flexDirection: 'column',
    borderStyle: 'round',
    borderColor: focused ? 'green' : 'gray',
    paddingX: 1,
    marginTop: 1,
  }, [
    createElement(Text, { key: 'title', color: focused ? 'green' : 'gray' }, `Workspace  ${snapshot.root}`),
    createElement(Text, {
      key: 'filter',
      color: filterQuery ? 'green' : 'gray',
    }, `filter: ${filterQuery || '(type to search)'}  ${filtered.length}/${flatNodes.length} entries`),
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
    ...(filtered.length === 0 ? [createElement(Text, { key: 'no-match', color: 'gray' }, 'no matching entries')] : []),
    ...(snapshot.truncated && !filterQuery ? [createElement(Text, { key: 'truncated', color: 'gray' }, `… truncated at ${snapshot.totalFiles} entries`)] : []),
    createElement(Text, { key: 'keys', color: 'gray' }, 'Type filters · Up/Down move · Enter inserts path · o editor cmd · Esc close'),
  ]);
}