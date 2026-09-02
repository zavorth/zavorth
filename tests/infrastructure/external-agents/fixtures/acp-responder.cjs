// ACP test fixture: speaks newline-delimited JSON-RPC over stdio.
// Responds to `initialize` with a valid result, then keeps running until stdin closes.

process.stdout.write('ZAVORTH-TEST-ACP-BANNER v1.0\n');
process.stdout.write('loading plugins...\n');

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
            result: {
              protocolVersion: 1,
              agentCapabilities: {},
              authMethods: [{ id: 'api-key', name: 'API Key' }],
            },
          })}\n`);
        }
      } catch {
        // ignore malformed lines in fixture
      }
    }
    newlineIndex = buffer.indexOf('\n');
  }
});

process.stdin.on('end', () => process.exit(0));
// Keep alive until killed.
setInterval(() => {}, 1_000);
