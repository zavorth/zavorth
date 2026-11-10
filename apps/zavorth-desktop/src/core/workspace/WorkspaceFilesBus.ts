import { atom } from 'nanostores';
import { desktopBridge } from '../bridge/DesktopBridge.js';
import {
  IPC_CHANNELS,
  type FileTreeNode,
  type ReadFileResult,
  type WorkspaceGetDiffResult,
  type WorkspaceDiffItem,
} from '../../../electron/bridge/IpcContracts.js';

// ============================================================================
// Authentic Fallback Data (Harness Studio Files & Changes Reference)
// ============================================================================

const FALLBACK_FILES: readonly ReadFileResult[] = [
  {
    path: 'c:/DEV WORKSPACE/index.html',
    relativePath: 'index.html',
    language: 'html',
    size: 980,
    content: `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Hello App</title>
  <link rel="stylesheet" href="styles.css">
</head>
<body>
  <header>
    <strong>Hello App</strong>
    <button class="btn" type="button">Sign in</button>
  </header>
  <main>
    <section class="card">
      <h1>Join the beta</h1>
      <p>Leave your name and email and we will send you an invite.</p>
      <form id="signup">
        <label>Name <input name="name" autocomplete="off" placeholder="Your name"></label>
        <label>Email <input name="email" type="email" autocomplete="off" placeholder="you@example.com"></label>
        <button class="btn" type="submit">Request invite</button>
      </form>
      <p class="note" id="thanks" hidden></p>
    </section>
    <section class="card">
      <h2>Counter</h2>
      <button class="btn" type="button" id="counter">Clicked 0 times</button>
    </section>
  </main>
  <!-- Development only: lets the Harness Studio Browser pane pick elements. -->
  <script src="/devpreview-companion.js"></script>
  <script src="app.js"></script>
</body>
</html>`,
  },
  {
    path: 'c:/DEV WORKSPACE/app.js',
    relativePath: 'app.js',
    language: 'javascript',
    size: 512,
    content: `document.getElementById('signup').addEventListener('submit', (e) => {
  e.preventDefault()
  const name = e.target.elements.name.value.trim()
  const thanks = document.getElementById('thanks')
  if (!name) return
  thanks.textContent = 'Thanks, ' + name + '! Check your inbox for the invite.'
  thanks.hidden = false
  e.target.reset()
})

let count = 0
const counter = document.getElementById('counter')
counter?.addEventListener('click', () => {
  count++
  counter.textContent = \`Clicked \${count} times\`
})`,
  },
  {
    path: 'c:/DEV WORKSPACE/styles.css',
    relativePath: 'styles.css',
    language: 'css',
    size: 780,
    content: `body { margin: 0; font: 15px/1.5 system-ui, sans-serif; color: #1c1d21; background: #f8f9fa; }
header { display: flex; align-items: center; justify-content: space-between; padding: 16px 24px; background: #fff; border-bottom: 1px solid #e4e4ea; }
main { max-width: 720px; margin: 32px auto; padding: 0 24px; }
.card { background: #fff; border: 1px solid #e4e4ea; border-radius: 12px; padding: 20px; margin-bottom: 16px; }
.btn { padding: 8px 16px; border-radius: 999px; border: 0; background: #247bbf; color: #fff; font: inherit; cursor: pointer; }`,
  },
  {
    path: 'c:/DEV WORKSPACE/README.md',
    relativePath: 'README.md',
    language: 'markdown',
    size: 240,
    content: `# Sample App

A tiny static page used to try out Harness Studio's Browser pane.

- \`index.html\` - the page
- \`styles.css\` - colours and spacing
- \`app.js\` - the counter and the beta sign-up form
- The form ignores an empty name.`,
  },
  {
    path: 'c:/DEV WORKSPACE/serve.py',
    relativePath: 'serve.py',
    language: 'python',
    size: 320,
    content: `import http.server
import socketserver

PORT = 5174
Handler = http.server.SimpleHTTPRequestHandler

with socketserver.TCPServer(("", PORT), Handler) as httpd:
    print(f"Serving at port {PORT}")
    httpd.serve_forever()`,
  },
  {
    path: 'c:/DEV WORKSPACE/devpreview-companion.js',
    relativePath: 'devpreview-companion.js',
    language: 'javascript',
    size: 420,
    content: `// Harness Studio Browser Element Picker Companion
window.addEventListener('message', (event) => {
  if (event.data?.type === 'PICK_ELEMENT') {
    console.log('Element picker activated');
  }
});`,
  },
];

const FALLBACK_TREE: readonly FileTreeNode[] = [
  {
    name: 'app.js',
    path: 'c:/DEV WORKSPACE/app.js',
    relativePath: 'app.js',
    isDirectory: false,
    extension: 'js',
    size: 512,
  },
  {
    name: 'devpreview-companion.js',
    path: 'c:/DEV WORKSPACE/devpreview-companion.js',
    relativePath: 'devpreview-companion.js',
    isDirectory: false,
    extension: 'js',
    size: 420,
  },
  {
    name: 'index.html',
    path: 'c:/DEV WORKSPACE/index.html',
    relativePath: 'index.html',
    isDirectory: false,
    extension: 'html',
    size: 980,
  },
  {
    name: 'README.md',
    path: 'c:/DEV WORKSPACE/README.md',
    relativePath: 'README.md',
    isDirectory: false,
    extension: 'md',
    size: 240,
  },
  {
    name: 'serve.py',
    path: 'c:/DEV WORKSPACE/serve.py',
    relativePath: 'serve.py',
    isDirectory: false,
    extension: 'py',
    size: 320,
  },
  {
    name: 'styles.css',
    path: 'c:/DEV WORKSPACE/styles.css',
    relativePath: 'styles.css',
    isDirectory: false,
    extension: 'css',
    size: 780,
  },
];

const FALLBACK_DIFF: WorkspaceGetDiffResult = {
  branch: 'main',
  totalAdditions: 4,
  totalDeletions: 2,
  files: [
    {
      file: 'README.md',
      additions: 1,
      deletions: 0,
      hunks: [
        { oldLine: 11, newLine: 11, type: 'context', content: '`index.html` - the page' },
        { oldLine: 12, newLine: 12, type: 'context', content: '`styles.css` - colours and spacing' },
        { oldLine: 13, newLine: 13, type: 'context', content: '`app.js` - the counter and the beta sign-up form' },
        { oldLine: 14, newLine: 14, type: 'add', content: 'The form ignores an empty name.' },
      ],
    },
    {
      file: 'app.js',
      additions: 2,
      deletions: 1,
      hunks: [
        { oldLine: 7, newLine: 7, type: 'context', content: 'e.preventDefault()' },
        { oldLine: 8, newLine: 8, type: 'context', content: 'const name = e.target.elements.name.value.trim()' },
        { oldLine: 9, newLine: 9, type: 'context', content: 'const thanks = document.getElementById(\'thanks\')' },
        { oldLine: 10, newLine: 10, type: 'del', content: 'thanks.textContent = \'Thanks, \' + (name || \'friend\') + \'! Your invite is on its way.\'' },
        { oldLine: 10, newLine: 10, type: 'add', content: 'if (!name) return' },
        { oldLine: 11, newLine: 11, type: 'add', content: 'thanks.textContent = \'Thanks, \' + name + \'! Check your inbox for the invite.\'' },
        { oldLine: 12, newLine: 12, type: 'context', content: 'thanks.hidden = false' },
        { oldLine: 13, newLine: 13, type: 'context', content: 'e.target.reset()' },
        { oldLine: 14, newLine: 14, type: 'context', content: '})' },
      ],
    },
    {
      file: 'styles.css',
      additions: 1,
      deletions: 1,
      hunks: [
        { oldLine: 2, newLine: 2, type: 'context', content: 'header { display: flex; align-items: center; justify-content: space-between; padding: 16px 24px; background: #fff; border-bottom: 1px solid #e4e4ea; }' },
        { oldLine: 3, newLine: 3, type: 'context', content: 'main { max-width: 720px; margin: 32px auto; padding: 0 24px; }' },
        { oldLine: 4, newLine: 4, type: 'context', content: '.card { background: #fff; border: 1px solid #e4e4ea; border-radius: 12px; padding: 20px; margin-bottom: 16px; }' },
        { oldLine: 5, newLine: 5, type: 'del', content: '.btn { padding: 8px 16px; border-radius: 8px; border: 0; background: #247bbf; color: #fff; font: inherit; cursor: pointer; }' },
        { oldLine: 5, newLine: 5, type: 'add', content: '.btn { padding: 8px 16px; border-radius: 999px; border: 0; background: #247bbf; color: #fff; font: inherit; cursor: pointer; }' },
      ],
    },
  ],
};

// ============================================================================
// NanoStores
// ============================================================================

export const fileTreeStore = atom<readonly FileTreeNode[]>(FALLBACK_TREE);
export const openFilesStore = atom<readonly ReadFileResult[]>([FALLBACK_FILES[0], FALLBACK_FILES[1]]);
export const activeFileStore = atom<ReadFileResult | null>(FALLBACK_FILES[0]);
export const fileFilterStore = atom<string>('');
export const workspaceDiffStore = atom<WorkspaceGetDiffResult | null>(FALLBACK_DIFF);
export const isLoadingTreeStore = atom<boolean>(false);
export const isLoadingDiffStore = atom<boolean>(false);

// ============================================================================
// Actions
// ============================================================================

export async function loadWorkspaceFileTree(rootPath?: string): Promise<void> {
  isLoadingTreeStore.set(true);
  try {
    if (desktopBridge.isElectron) {
      const tree = await desktopBridge.sendIpc<readonly FileTreeNode[]>(
        IPC_CHANNELS.WORKSPACE_READ_TREE,
        { rootPath, maxDepth: 4 }
      );
      if (Array.isArray(tree) && tree.length > 0) {
        fileTreeStore.set(tree);
        // If no file currently active, activate first leaf file
        const findFirstFile = (nodes: readonly FileTreeNode[]): FileTreeNode | null => {
          for (const node of nodes) {
            if (!node.isDirectory) return node;
            if (node.children) {
              const found = findFirstFile(node.children);
              if (found) return found;
            }
          }
          return null;
        };
        const first = findFirstFile(tree);
        if (first && !activeFileStore.get()) {
          await openFileInEditor(first);
        }
        return;
      }
    }
    // Fallback when outside electron or empty
    fileTreeStore.set(FALLBACK_TREE);
    if (!activeFileStore.get()) {
      activeFileStore.set(FALLBACK_FILES[0]);
    }
  } catch (err) {
    console.error('Failed to load workspace file tree:', err);
    fileTreeStore.set(FALLBACK_TREE);
  } finally {
    isLoadingTreeStore.set(false);
  }
}

export async function openFileInEditor(
  file: FileTreeNode | { path: string; relativePath?: string; name?: string }
): Promise<void> {
  const currentOpen = openFilesStore.get();
  const existing = currentOpen.find((f) => f.path === file.path);
  if (existing) {
    activeFileStore.set(existing);
    return;
  }

  // Check fallback files first if matching
  const matchingFallback = FALLBACK_FILES.find(
    (f) => f.path === file.path || f.relativePath === file.relativePath || f.relativePath === ('name' in file ? file.name : '')
  );

  if (desktopBridge.isElectron) {
    try {
      const result = await desktopBridge.sendIpc<ReadFileResult>(
        IPC_CHANNELS.WORKSPACE_READ_FILE,
        { filePath: file.path }
      );
      if (result && typeof result.content === 'string') {
        openFilesStore.set([...currentOpen, result]);
        activeFileStore.set(result);
        return;
      }
    } catch (err) {
      console.error('Failed to read file from disk:', file.path, err);
    }
  }

  if (matchingFallback) {
    openFilesStore.set([...currentOpen, matchingFallback]);
    activeFileStore.set(matchingFallback);
    return;
  }

  // Create lightweight placeholder if unreadable
  const ext = (file.path.split('.').pop() || 'txt').toLowerCase();
  const relPath = file.relativePath || ('name' in file && file.name ? file.name : file.path);
  const fallbackItem: ReadFileResult = {
    path: file.path,
    relativePath: relPath,
    content: `// Preview of ${relPath}\n// File loaded in Zavorth Sovereign Editor\n`,
    language: ext === 'ts' || ext === 'tsx' ? 'typescript' : ext === 'py' ? 'python' : ext === 'json' ? 'json' : 'plaintext',
    size: 64,
  };
  openFilesStore.set([...currentOpen, fallbackItem]);
  activeFileStore.set(fallbackItem);
}

export function closeFileTab(filePath: string): void {
  const currentOpen = openFilesStore.get();
  const filtered = currentOpen.filter((f) => f.path !== filePath);
  openFilesStore.set(filtered);

  const active = activeFileStore.get();
  if (active && active.path === filePath) {
    if (filtered.length > 0) {
      activeFileStore.set(filtered[filtered.length - 1]);
    } else {
      activeFileStore.set(null);
    }
  }
}

export function selectActiveTab(filePath: string): void {
  const currentOpen = openFilesStore.get();
  const found = currentOpen.find((f) => f.path === filePath);
  if (found) {
    activeFileStore.set(found);
  }
}

export async function loadWorkspaceDiff(cwd?: string): Promise<void> {
  isLoadingDiffStore.set(true);
  try {
    if (desktopBridge.isElectron) {
      const diff = await desktopBridge.sendIpc<WorkspaceGetDiffResult>(
        IPC_CHANNELS.WORKSPACE_GET_DIFF,
        { cwd }
      );
      if (diff && Array.isArray(diff.files)) {
        workspaceDiffStore.set(diff);
        return;
      }
    }
    workspaceDiffStore.set(FALLBACK_DIFF);
  } catch (err) {
    console.error('Failed to load workspace diff:', err);
    workspaceDiffStore.set(FALLBACK_DIFF);
  } finally {
    isLoadingDiffStore.set(false);
  }
}
