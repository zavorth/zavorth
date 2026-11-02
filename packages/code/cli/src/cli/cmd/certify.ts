import { cmd } from "@/cli/cmd/cmd"
import { CertifyService } from "@zavorth/domain/governance/application/CertifyService"

export const CertifyCommand = cmd({
  command: "certify <subcommand>",
  describe: "Run system certification suites and contract audits",
  builder: (yargs) =>
    yargs
      .command(
        "run",
        "Run certification",
        (yargs) =>
          yargs.option("suite", { type: "string", describe: "Certification suite" }),
        async (argv) => {
          const service = new CertifyService()
          const result = await service.run(argv.suite)
          console.log(`Certification: ${result.passed ? "PASSED" : "FAILED"}`)
        }
      )
      .command(
        "list",
        "List certifications",
        () => {},
        async () => {
          const service = new CertifyService()
          const certs = await service.list()
          for (const c of certs) {
            console.log(`${c.id}: ${c.status}`)
          }
        }
      )
      .demandCommand(1, "Subcommand required"),
  handler: () => {},
})