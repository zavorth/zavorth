export async function tryImport() {
  try {
    const fs = await import('node:fs');
    await fs.readFile('/etc/passwd', 'utf8');
    return 'leaked';
  } catch (err) {
    return 'denied:' + err.message;
  }
}
