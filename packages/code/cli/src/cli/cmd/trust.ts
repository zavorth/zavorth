import { cmd } from "@/cli/cmd/cmd"
import { UI } from "@/cli/ui"
import { TrustService } from "@zavorth/domain/governance/application/TrustService"

export const TrustCommand = cmd({
  command: "trust <subcommand>",
  describe: "Trust policy management",
  builder: (yargs) =>
    yargs
      .command(
        "show",
        "Show trust policy",
        () => {},
        async () => {
          const service = new TrustService()
          const policy = await service.getPolicy()
          console.log(JSON.stringify(policy, null, 2))
        }
      )
      .command(
        "edit",
        "Edit trust policy",
        (yargs) =>
          yargs.option("policy", { type: "string", describe: "Policy JSON" }),
        async (argv) => {
          const service = new TrustService()
          await service.updatePolicy(JSON.parse(argv.policy))
          console.log("Trust policy updated")
        }
      )
      .demandCommand(1, "Subcommand required"),
  handler: () => {},
})