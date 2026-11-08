import { vi } from "vitest";
import * as existingWrites from "../../state/zavorth-state-db-existing-write.js";

export function beforeIntentWriteAdmission(operation: () => void) {
  const write = existingWrites.runExistingZavorthStateWriteTransaction;
  vi.spyOn(existingWrites, "runExistingZavorthStateWriteTransaction").mockImplementation(
    (mutate, options, contract) => {
      if (contract.operationLabel === "gateway.restart-intent.write") {
        operation();
      }
      return write(mutate, options, contract);
    },
  );
}
