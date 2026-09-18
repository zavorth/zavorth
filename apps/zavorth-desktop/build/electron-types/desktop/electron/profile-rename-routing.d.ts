export interface ProfileRenameRequest {
    body?: unknown;
    method?: unknown;
    path?: unknown;
}
export interface ProfileRename {
    newName: string;
    oldName: string;
}
export interface ProfileRenameLifecycleDeps {
    isValidProfileName: (profile: string) => boolean;
    primaryProfileKey: () => string;
    reloadPrimaryWindow: () => void;
    restartPrimaryBackend: () => Promise<void>;
    teardownPoolBackendAndWait: (profile: string) => Promise<void>;
    teardownPrimaryBackendAndWait: () => Promise<void>;
    writeActiveDesktopProfile: (profile: string) => void;
}
export interface ProfileRenameLifecycle {
    complete: () => Promise<void>;
    kind: 'pool' | 'primary';
    rename: ProfileRename;
    rollback: () => Promise<void>;
    routeProfile: null;
}
export declare function profileRenameFromRequest(request: ProfileRenameRequest | null | undefined): ProfileRename | null;
export declare function prepareProfileRenameLifecycle(request: ProfileRenameRequest | null | undefined, deps: ProfileRenameLifecycleDeps): Promise<ProfileRenameLifecycle | null>;
