declare function readDirForIpc(dirPath: any, options?: any): Promise<{
    entries: any[];
    error: any;
} | {
    entries: any[];
    error?: undefined;
}>;
export { readDirForIpc };
