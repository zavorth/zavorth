const fs = require('node:fs');

async function writeNote(text) {
  await fs.writeFile('note.txt', text, 'utf8');
  return 'written';
}

module.exports = { writeNote };
