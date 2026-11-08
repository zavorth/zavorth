import "../test/helpers/postgres-pool-roots-preload.mjs";
import { setEnvironmentData } from "node:worker_threads";

const connection = new URL(import.meta.url).searchParams.get("connection");
if (!connection) {
  throw new Error("Database conformance preload requires a connection");
}
setEnvironmentData("zavorth.test.workboard.connection", connection);
setEnvironmentData("zavorth.test.state.conformance.connection", connection);
