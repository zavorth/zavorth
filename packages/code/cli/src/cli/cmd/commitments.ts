import { cmd } from "@/cli/cmd/cmd"
import { CommitmentsService } from "@zavorth/domain/governance/application/CommitmentsService"

export const CommitmentsCommand = cmd({
  command: "commitments <subcommand>",
  describe: "Inspect commitments ledger and active SLAs",
  builder: (yargs) =>
    yargs
      .command(
        "list",
        "List commitments",
        () => {},
        async () => {
          const service = new CommitmentsService()
          const commitments = await service.list()
          for (const c of commitments) {
            console.log(`${c.id}: ${c.sla}`)
          }
        }
      )
      .demandCommand(1, "Subcommand required"),
  handler: () => {},
})