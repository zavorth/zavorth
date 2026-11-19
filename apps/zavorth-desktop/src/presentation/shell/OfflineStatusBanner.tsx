import React from 'react';

export interface OfflineStatusBannerProps {
  readonly onReconnect?: () => void;
}

/**
 * OfflineStatusBanner has been superseded by bottom indicators matching legacy desktop:
 * - SidebarConnectionStatus at the bottom of the sidebar rail
 * - Bottom gateway indicator on the empty home screen (EmptySessionView)
 * 
 * This component intentionally renders null to eliminate the floating banner overlay.
 */
export const OfflineStatusBanner: React.FC<OfflineStatusBannerProps> = () => {
  return null;
};
