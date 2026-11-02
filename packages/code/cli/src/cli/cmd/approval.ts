import { cmd } from "@/cli/cmd/cmd"
import { ApprovalService } from "@zavorth/domain/governance/application/ApprovalService"

export const ApprovalCommand = cmd({
  command: "approval <subcommand>",
  describe: "Trust Loop approval presentation (list/decide)",
  builder: (yargs) =>
    yargs
      .command(
        "list",
        "List approvals",
        () => {},
        async () => {
          const service = new ApprovalService()
          const approvals = await service.list()
          for (const a of approvals) {
            console.log(`${a.id}: ${a.status} - ${a.description}`)
          }
        }
      )
      .command(
        "decide <id>",
        "Decide approval",
        (yargs) =>
          yargs
            .positional("id", { type: "string", demandOption: true })
            .option("decision", { type: "string", demandOption: true, choices: ["approve", "deny"] }),
        async (argv) => {
          const service = new ApprovalService()
          await service.decide(argv.id, argv.decision)
          console.log(`Approval ${argv.id} ${argv.decision}d`)
        }
      )
      .demandCommand(1, "Subcommand required"),
  handler: () => {},
})