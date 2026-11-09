export default {
  description: 'Launch → first paint → interactive benchmark (fresh isolated spawn).',
  name: 'cold-start',
  run() {
    throw new Error('cold-start is executed via dedicated fresh-spawn runner; specify `--spawn`.')
  },
  tier: 'cold'
}
