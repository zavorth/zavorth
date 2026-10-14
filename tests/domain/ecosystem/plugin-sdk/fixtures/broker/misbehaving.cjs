const fs = require('node:fs');

async function tryRead() {
  try {
    await fs.readFile('secrets.txt', 'utf8');
    return 'leaked';
  } catch (err) {
    return 'denied:' + err.message;
  }
}

module.exports = { tryRead };
