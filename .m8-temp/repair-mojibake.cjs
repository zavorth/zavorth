const fs = require('fs');
const path = require('path');
const iconv = require('iconv-lite');
const targets = process.argv.slice(2);
for (const f of targets) {
  try {
    const text = fs.readFileSync(f, 'utf8');
    const buf = iconv.encode(text, 'cp1252');
    const fixed = buf.toString('utf8');
    fs.writeFileSync(f, fixed, 'utf8');
    const bad = fixed.match(/Ã¢|Â€|â€|âœ|�/);
    console.log(bad ? 'STILL:' : 'OK:', path.basename(f));
  } catch (e) {
    console.log('ERR:', path.basename(f), e.message);
  }
}
