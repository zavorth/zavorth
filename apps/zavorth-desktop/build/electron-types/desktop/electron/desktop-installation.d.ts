import crypto from 'node:crypto';
declare const INSTALLATION_ID_RE: RegExp;
declare function parseInstallationId(raw: any): any;
declare function readInstallationId(filePath: any): any;
declare function loadOrCreateInstallationId(filePath: any, randomUUID?: typeof crypto.randomUUID): any;
declare function sshOwnershipId(installationId: any, scope: any): string;
export { INSTALLATION_ID_RE, loadOrCreateInstallationId, parseInstallationId, readInstallationId, sshOwnershipId };
