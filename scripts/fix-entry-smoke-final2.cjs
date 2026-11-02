const fs = require('fs');
const content = fs.readFileSync('scripts/smoke-entry-tui.mjs', 'utf8');

// Find and replace the specific lines
const lines = content.split('\n');
for (let i = 0; i < lines.length; i++) {
  if (lines[i].includes('Default path → product home')) {
    lines[i] = lines[i].replace('product home (offline; Code TUI is explicit', 'Code TUI (Phase 1: bare \'zavorth\' opens TUI');
  }
  if (lines[i].includes('/Zavorth|product home|Usage:|capabilities/i.test(defaultOut)')) {
    lines[i] = lines[i].replace('/Zavorth|product home|Usage:|capabilities/i.test(defaultOut)', 'defaultOut.includes(\'TUI_OK\')');
  }
  if (lines[i].includes('!defaultOut.includes(\'TUI_OK\')')) {
    lines[i] = lines[i].replace('!defaultOut.includes(\'TUI_OK\')', 'defaultOut.includes(\'TUI_OK\')');
  }
  if (lines[i].includes('default path must not auto-launch Code TUI')) {
    lines[i] = lines[i].replace('default path must not auto-launch Code TUI (got TUI local)', 'default path must launch Code TUI (got TUI local)');
  }
  if (lines[i].includes('defaults to product home (Code TUI is explicit)')) {
    lines[i] = lines[i].replace('defaults to product home (Code TUI is explicit)', 'defaults to Code TUI (Phase 1 behavior)');
  }

const newContent = lines.join('\n');
fs.writeFileSync('scripts/smoke-entry-tui.mjs', newContent, 'utf8');
console.log('Done');