import { ZavorthLiveCertificationMatrixService } from '../src/application/services/ZavorthLiveCertificationMatrixService.js';

async function main() {
  const asJson = process.argv.includes('--json');
  const requirePass = process.argv.includes('--require-pass');
  const service = new ZavorthLiveCertificationMatrixService();
  const snapshot = await service.buildSnapshot();

  if (asJson) {
    console.log(JSON.stringify(snapshot, null, 2));
  } else {
    console.log(service.formatSnapshotText(snapshot));
  }

  if (requirePass && snapshot.status !== 'passed') {
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
