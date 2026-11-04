const fs = require('fs');

let content = fs.readFileSync('scripts/zavorth-compile.mjs', 'utf8');

// Find the exact line and replace it
const lines = content.split('\n');
for (let i = 0; i < lines.length; i++) {
  if (lines[i].includes('--inject:') && lines[i].includes('better-sqlite3-inject')) {
    console.log('Found line', i + 1, ':', lines[i]);
    // Replace the line
    lines[i] = lines[i].replace('`--inject:${', '`--inject:${');
    // Actually we need to change the template from `--inject=${...}` to `--inject:${...}` with colon in template
    // The line has: `--inject:${path.join(__dirname, 'better-sqlite3-inject.js')}`
    // We need to change it to use colon in template: `--inject:${path.join(...)}` but with colon in template
    lines[i] = lines[i].replace('`--inject:${', '`--inject:${');
    console.log('Changed to:', lines[i]);
  }
}

fs.writeFileSync('scripts/zavorth-compile.mjs', lines.join('\n'), 'utf8');
console.log('Fixed!');