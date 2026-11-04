const fs = require('fs');

let content = fs.readFileSync('scripts/zavorth-compile.mjs', 'utf8');

const lines = content.split('\n');
for (let i = 0; i < lines.length; i++) {
  if (lines[i].includes('--inject:') && lines[i].includes('better-sqlite3-inject')) {
    console.log('Found line', i + 1, ':', lines[i]);
    lines[i] = "    `--inject:${path.join(__dirname, 'better-sqlite3-inject.js')}`,";
    console.log('Changed to:', lines[i]);
  }
}

fs.writeFileSync('scripts/zavorth-compile.mjs', lines.join('\n'), 'utf8');
console.log('Done!');