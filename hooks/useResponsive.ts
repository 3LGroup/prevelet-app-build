import { Platform, useWindowDimensions } from 'react-native'

/**
 * Responsive breakpoints for the web build. Native phones always report
 * isWide=false, so all web-desktop layout is opt-in and never affects Expo Go.
 *   isWide    → web ≥ 900px  (show the sidebar rail, use multi-column content)
 *   isDesktop → web ≥ 1200px (roomier grids)
 */
export function useResponsive() {
  const { width, height } = useWindowDimensions()
  const isWeb = Platform.OS === 'web'
  return {
    width,
    height,
    isWeb,
    isWide: isWeb && width >= 900,
    isDesktop: isWeb && width >= 1200,
    // Max content width so cards don't stretch edge-to-edge on huge monitors.
    contentMaxWidth: width >= 1500 ? 1360 : undefined,
  }
}
