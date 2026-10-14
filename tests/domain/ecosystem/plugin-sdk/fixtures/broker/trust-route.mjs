import fs from 'node:fs';

export function register(ctx) {
  ctx.bindCapability('demo.echo', async (request) => ({
    output: { echoed: request.input.text ?? null },
  }));
  ctx.bindCapability('demo.read', async () => {
    try {
      const content = await fs.readFile('secrets.txt', 'utf8');
      return { output: content };
    } catch (error) {
      return { output: 'denied:' + (error && error.message ? error.message : String(error)) };
    }
  });
}
