import { useLocation } from 'react-router'

import { appViewForPath, isOverlayView } from '@/app/routes'

export function useRouteOverlayActive(): boolean {
  const { pathname } = useLocation()
  return isOverlayView(appViewForPath(pathname))
}
