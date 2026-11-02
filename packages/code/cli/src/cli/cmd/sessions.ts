import { cmd } from "@/cli/cmd/cmd"
import { SessionStore } from "@zavorth/domain/session/application/SessionStore"

export const SessionsCommand = cmd({
  command: "sessions <subcommand>",
  describe: "Inspect active and historical conversation sessions",
  builder: (yargs) =>
    yargs
      .command(
        "list",
        "List sessions",
        () => {},
        async () => {
          const store = new SessionStore()
          const sessions = await store.list()
          for (const s of sessions) {
            console.log(`${s.id}: ${s.title}`)
          }
        }
      )
      .command(
        "show <id>",
        "Show session",
        (yargs) => yargs.positional("id", { type: "string", demandOption: true }),
        async (argv) => {
          const store = new SessionStore()
          const session = await store.get(argv.id)
          console.log(JSON.stringify(session, null, 2))
        }
      )
      .demandCommand(1, "Subcommand required"),
  handler: () => {},
})