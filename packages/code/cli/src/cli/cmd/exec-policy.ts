import { cmd } from "@/cli/cmd/cmd"
import { ExecPolicyService } from "@zavorth/domain/governance/application/ExecPolicyService"

export const ExecPolicyCommand = cmd({
  command: "exec-policy <subcommand>",
  describe: "Inspect and configure command execution policies",
  builder: (yargs) =>
    yargs
      .command(
        "show",
        "Show policy",
        () => {},
        async () => {
          const service = new ExecPolicyService()
          const policy = await service.get()
          console.log(JSON.stringify(policy, null, 2))
        }
      )
      .command(
        "set <policy>",
        "Set policy",
        (yargs) => yargs.positional("policy", { type: "string", demandOption: true }),
        async (argv) => {
          const service = new ExecPolicyService()
          await service.set(argv.policy)
          console.log("Execution policy set")
        }
      )
      .demandCommand(1, "Subcommand required"),
  handler: () => {},
})