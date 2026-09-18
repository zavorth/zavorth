import fs from 'node:fs';
declare function findGitRoot(start: any, fsImpl?: typeof fs): any;
declare function gitRootForIpc(startPath: any, options?: {
    fs?: typeof fs;
}): Promise<any>;
export { findGitRoot, gitRootForIpc };
