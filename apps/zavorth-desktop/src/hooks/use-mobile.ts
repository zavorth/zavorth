import { useMediaQuery } from './use-media-query'

export const DOCKED_SIDEBAR_MIN_PX = 768

export const useIsMobile = (): boolean => {
  const breakpointRem = (DOCKED_SIDEBAR_MIN_PX - 1) / 16
  return useMediaQuery(`(max-width: ${breakpointRem}rem)`)
}
