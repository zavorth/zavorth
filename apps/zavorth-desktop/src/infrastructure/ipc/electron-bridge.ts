export interface ElectronBridgeAdapter {
  getConnection: () => Promise<any>
  getVersion: () => Promise<string>
  openExternal: (url: string) => Promise<void>
}

export const electronBridge: ElectronBridgeAdapter = {
  getConnection: async () => (window.zavorthDesktop || window.hermesDesktop)?.getConnection(),
  getVersion: async () => {
    const version = await (window.zavorthDesktop || window.hermesDesktop)?.getVersion?.()
    return typeof version === 'string' ? version : (version?.appVersion ?? '2.0.0')
  },
  openExternal: async (url: string) => (window.zavorthDesktop || window.hermesDesktop)?.openExternal?.(url)
}
