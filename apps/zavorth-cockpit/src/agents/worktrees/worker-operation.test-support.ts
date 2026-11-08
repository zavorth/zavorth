import { vi } from "vitest";
import * as stateWorker from "../../state/zavorth-state-worker-store.js";
import type { DomainScope } from "../../state/zavorth-state-worker-store.types.js";

type OperationOptions = Parameters<typeof stateWorker.runZavorthStateWorkerOperation>[2];

export function interceptWorktreeWorkerOperation(
  intercept: (execute: DomainScope["execute"]) => DomainScope["execute"],
  configure?: (options: OperationOptions) => OperationOptions,
) {
  const run = stateWorker.runZavorthStateWorkerOperation;
  return vi
    .spyOn(stateWorker, "runZavorthStateWorkerOperation")
    .mockImplementation((context, operation, options) =>
      run(
        context,
        (scope) => operation({ execute: intercept(scope.execute.bind(scope)) }),
        configure ? configure(options) : options,
      ),
    );
}
