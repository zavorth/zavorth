export interface ElectronBridgeAdapter {
  getConnection: () => Promise<any>
  getVersion: () => Promise<string>
  openExternal: (url: string) => Promise<void>
}

export const electronBridge: ElectronBridgeAdapter = {
  getConnection: async () => (window.zavorthDesktop || window.zavorthDesktop)?.getConnection(),
  getVersion: async () => {
    const version = await (window.zavorthDesktop || window.zavorthDesktop)?.getVersion?.()
    return typeof version === 'string' ? version : (version?.appVersion ?? '2.0.0')
  },
  openExternal: async (url: string) => (window.zavorthDesktop || window.zavorthDesktop)?.openExternal?.(url)
}
