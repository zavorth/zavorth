interface NodeTlsCaApi {
    getCACertificates(type?: 'default' | 'system'): string[];
    setDefaultCACertificates(certificates: string[]): void;
}
interface WindowsSystemCaResult {
    applied: boolean;
    systemCertificateCount: number;
    totalCertificateCount: number;
    error?: string;
}
declare function installWindowsSystemCaTrust(tlsApi: NodeTlsCaApi, platform?: NodeJS.Platform): WindowsSystemCaResult;
export { installWindowsSystemCaTrust };
export type { NodeTlsCaApi, WindowsSystemCaResult };
