import React from 'react';
import { ModelSelectorModal, type ModelSelectorModalProps, CATALOG_MODELS, AVAILABLE_MODELS } from './ModelSelectorModal';
import type { ModelOption } from '../../../core/providers/ProvidersBus';

export type { ModelOption };
export type ModelSelectorPopoverProps = ModelSelectorModalProps;
export { CATALOG_MODELS, AVAILABLE_MODELS, ModelSelectorModal };

/** Backwards-compatible export routing to the centered modal with backdrop blur. */
export const ModelSelectorPopover: React.FC<ModelSelectorPopoverProps> = (props) => {
  return <ModelSelectorModal {...props} />;
};
