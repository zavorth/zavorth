import React from 'react';
import { ZavorthControlControlShell, type ZavorthControlModel } from './zavorth-control/components/ZavorthControlControlShell';

export function ControlPageClientView({ model }: { model: ZavorthControlModel }) {
  return <ZavorthControlControlShell model={model} />;
}
