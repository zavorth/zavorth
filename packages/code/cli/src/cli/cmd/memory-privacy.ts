import { cmd } from "@/cli/cmd/cmd"
import { MemoryPrivacyService } from "@zavorth/domain/memory/application/MemoryPrivacyService"

export const MemoryPrivacyCommand = cmd({
  command: "memory-privacy",
  describe: "Memory Privacy OS — what it remembers, why, forget with proof",
  builder: (yargs) =>
    yargs.option("json", { type: "boolean", describe: "JSON output" }),
  handler: async (argv) => {
    const service = new MemoryPrivacyService()
    const report = await service.getReport()
    if (argv.json) {
      console.log(JSON.stringify(report, null, 2))
    } else {
      console.log(`Retention: ${report.retentionDays} days`)
      console.log(`Encrypted: ${report.encrypted ? "Yes" : "No"}`)
      console.log(`Auto-forget: ${report.autoForget ? "Enabled" : "Disabled"}`)
    }
  },
})