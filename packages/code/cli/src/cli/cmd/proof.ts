import { cmd } from "@/cli/cmd/cmd"
import { ProofLedgerService } from "@zavorth/domain/governance/application/ProofLedgerService"

export const ProofCommand = cmd({
  command: "proof <subcommand>",
  describe: "Trust Loop unified receipt ledger (list/show/export)",
  builder: (yargs) =>
    yargs
      .command(
        "list",
        "List proofs",
        () => {},
        async () => {
          const service = new ProofLedgerService()
          const proofs = await service.list()
          for (const p of proofs) {
            console.log(`${p.id}: ${p.type} - ${p.status}`)
          }
        }
      )
      .command(
        "show <id>",
        "Show proof",
        (yargs) => yargs.positional("id", { type: "string", demandOption: true }),
        async (argv) => {
          const service = new ProofLedgerService()
          const proof = await service.get(argv.id)
          console.log(JSON.stringify(proof, null, 2))
        }
      )
      .command(
        "export",
        "Export proofs",
        () => {},
        async () => {
          const service = new ProofLedgerService()
          const data = await service.export()
          console.log(JSON.stringify(data, null, 2))
        }
      )
      .demandCommand(1, "Subcommand required"),
  handler: () => {},
})