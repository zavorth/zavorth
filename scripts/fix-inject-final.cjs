const fs = require('fs');

let content = fs.readFileSync('scripts/zavorth-compile.mjs', 'utf8');

// Find and replace the exact line
const oldLine = "    `--inject:${path.join(__dirname, 'better-sqlite3-inject.js')}`,";
const newLine = "    `--inject:${path.join(__dirname, 'better-sqlite3-inject.js')}`,";

if (content.includes(oldLine)) {
  content = content.replace(oldLine, newLine);
  fs.writeFileSync('scripts/zavorth-compile.mjs', content, 'utf8');
  console.log('Fixed!');
} else {
  console.log('Line not found!');
}