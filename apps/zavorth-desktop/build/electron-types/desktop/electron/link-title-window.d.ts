export declare function linkTitleWindowOptions(partitionSession: any): {
    show: boolean;
    width: number;
    height: number;
    webPreferences: {
        contextIsolation: boolean;
        javascript: boolean;
        nodeIntegration: boolean;
        sandbox: boolean;
        session: any;
        webSecurity: boolean;
    };
};
export declare function createLinkTitleWindow(BrowserWindow: any, partitionSession: any): any;
export declare function guardLinkTitleSession(partitionSession: any): void;
export declare function readLinkTitleWindowTitle(window: any): any;
