// ACP test fixture: responds to initialize with a JSON-RPC error.

let buffer = '';
process.stdin.on('data', (chunk) => {
  buffer += chunk.toString('utf8');
  let newlineIndex = buffer.indexOf('\n');
  while (newlineIndex >= 0) {
    const line = buffer.slice(0, newlineIndex).trim();
    buffer = buffer.slice(newlineIndex + 1);
    if (line) {
      try {
        const parsed = JSON.parse(line);
        if (parsed.method === 'initialize') {
          process.stdout.write(`${JSON.stringify({
            jsonrpc: '2.0',
            id: parsed.id,
            error: { code: -32601, message: 'initialize not supported in this mode' },
          })}\n`);
        }
      } catch {
        // ignore
      }
    }
    newlineIndex = buffer.indexOf('\n');
  }
});

process.stdin.on('end', () => process.exit(0));
setInterval(() => {}, 1_000);
