import React from 'react';
import { ProviderGlyph } from '@zavorth/ui';

export interface ProviderIconProps {
  readonly providerId: string;
  readonly providerName?: string;
  readonly size?: number;
  readonly className?: string;
}

/**
 * Unified AI Provider icon backed by @zavorth/ui's 2026 icon registry
 * (@lobehub/icons-static-svg + simple-icons + @tabler/icons-react).
 */
export const ProviderIcon: React.FC<ProviderIconProps> = ({
  providerId,
  providerName = '',
  size = 16,
  className = '',
}) => {
  const key = (providerId || providerName || 'ai').trim();
  return <ProviderGlyph name={key} size={size} className={className} />;
};
