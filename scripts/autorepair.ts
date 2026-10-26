import { runAutoRepairCli } from '../src/presentation/cli/AutoRepairCli.ts.js';

void runAutoRepairCli(process.argv.slice(2)).then((exitCode) => {
  process.exit(exitCode);
}).catch((error) => {
  console.error(`Auto-repair CLI failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
