import { memo } from 'react';
import { File as FileIcon, X as RemoveIcon } from '../icons';
import { t } from '../i18n';
import { parseAttachmentRefs, removeAttachmentRef } from './attachmentRefs';

interface ComposerAttachmentsProps {
  value: string;
  onChange: (next: string) => void;
}

/**
 * Visual chips over the real `@file:` / `@image:` mentions in the message.
 * Removing a chip removes its mention from the submitted text.
 */
export const ComposerAttachments = memo(function ComposerAttachments({ value, onChange }: ComposerAttachmentsProps) {
  const attachments = parseAttachmentRefs(value);
  if (attachments.length === 0) return null;

  return (
    <div className="zvd-composer-attachments" role="list" aria-label={t('composer.attachments.label')}>
      {attachments.map((attachment, position) => {
        const displayName = attachment.name || t('composer.attachments.imageName');
        return (
          <span key={`${attachment.ref}-${position}`} className="zvd-composer-attachment" role="listitem">
            {attachment.kind === 'image' && attachment.isDataUrl ? (
              <img
                className="zvd-composer-attachment__thumb"
                src={attachment.target}
                alt={displayName}
              />
            ) : (
              <span className="zvd-composer-attachment__file">
                <FileIcon aria-hidden="true" size={15} stroke={1.8} />
                <strong>{displayName}</strong>
              </span>
            )}
            <button
              type="button"
              className="zvd-composer-attachment__remove"
              aria-label={t('composer.attachments.remove').replace('{name}', displayName)}
              onClick={() => onChange(removeAttachmentRef(value, attachment.ref))}
            >
              <RemoveIcon aria-hidden="true" size={12} stroke={2.2} />
            </button>
          </span>
        );
      })}
    </div>
  );
});
