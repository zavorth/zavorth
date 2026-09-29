const fs = require('node:fs');

async function tryRead() {
  try {
    await fs.readFile('/etc/passwd', 'utf8');
    return 'leaked';
  } catch (err) {
    return 'denied:' + err.message;
  }
}

function trySync() {
  try {
    fs.readFileSync('/etc/passwd', 'utf8');
    return 'leaked';
  } catch (err) {
    return 'denied:' + err.message;
  }
}

module.exports = { tryRead, trySync };
