import {
  closeZavorthStateDatabaseForTest,
  openZavorthStateDatabase,
} from "../state/zavorth-state-db.js";

/** Each profile needs the shared database and its matching local credential owner. */
export function initializeExistingUpdateProfile(env: NodeJS.ProcessEnv = process.env): void {
  openZavorthStateDatabase({ env });
  closeZavorthStateDatabaseForTest();
}
