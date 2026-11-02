import { cmd } from "@/cli/cmd/cmd"
import { StateService } from "@zavorth/domain/system/application/StateService"

export const StateCommand = cmd({
  command: "state <subcommand>",
  describe: "Inspect and debug operational state stores",
  builder: (yargs) =>
    yargs
      .command(
        "show",
        "Show state",
        () => {},
        async () => {
          const service = new StateService()
          const state = await service.show()
          console.log(JSON.stringify(state, null, 2))
        }
      )
      .command(
        "export",
        "Export state",
        () => {},
        async () => {
          const service = new StateService()
          const data = await service.export()
          console.log(JSON.stringify(data, null, 2))
        }
      )
      .demandCommand(1, "Subcommand required"),
  handler: () => {},
})