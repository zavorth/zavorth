import { cmd } from "@/cli/cmd/cmd"
import { UI } from "@/cli/ui"
import { ApprovalService } from "@zavorth/domain/governance/application/ApprovalService"

export const ApproveCommand = cmd({
  command: "approve <subcommand>",
  describe: "Approval management",
  builder: (yargs) =>
    yargs
      .command(
        "list",
        "List pending approvals",
        () => {},
        async () => {
          const service = new ApprovalService()
          const approvals = await service.listPending()
          for (const a of approvals) {
            console.log(`${a.id}: ${a.description} (${a.riskLevel})`)
          }
        }
      )
      .command(
        "status",
        "Show approval status",
        (yargs) =>
          yargs.positional("id", { type: "string", demandOption: true }),
        async (argv) => {
          const service = new ApprovalService()
          const approval = await service.getStatus(argv.id)
          console.log(`${approval.id}: ${approval.status} - ${approval.details}`)
        }
      )
      .command(
        "grant <id>",
        "Grant approval",
        (yargs) =>
          yargs.positional("id", { type: "string", demandOption: true }),
        async (argv) => {
          const service = new ApprovalService()
          await service.grant(argv.id)
          console.log(`Approval ${argv.id} granted`)
        }
      )
      .command(
        "deny <id>",
        "Deny approval",
        (yargs) =>
          yargs.positional("id", { type: "string", demandOption: true }),
        async (argv) => {
          const service = new ApprovalService()
          await service.deny(argv.id)
          console.log(`Approval ${argv.id} denied`)
        }
      )
      .demandCommand(1, "Subcommand required"),
  handler: () => {},
})