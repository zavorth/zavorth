import React from 'react';
import { ZavorthCodeEditor } from '../../ide/ZavorthCodeEditor';

export interface StudioCodeViewerProps {
  readonly content: string;
  readonly language: string;
  readonly filePath?: string | undefined;
  readonly onChange?: ((newContent: string) => void) | undefined;
  readonly isReadOnly?: boolean | undefined;
}

/**
 * Studio Code Viewer powered by Zavorth's native CodeMirror 6+ Monaco-parity editor.
 */
export const StudioCodeViewer: React.FC<StudioCodeViewerProps> = ({
  content,
  language,
  filePath,
  onChange,
  isReadOnly = false,
}) => {
  const syntheticPath = filePath || `buffer.${language || 'txt'}`;
  return (
    <div data-testid="studio-code-viewer" className="flex-1 flex flex-col overflow-hidden bg-zv-canvas">
      <ZavorthCodeEditor
        filePath={syntheticPath}
        value={content}
        readOnly={isReadOnly}
        onChange={onChange}
      />
    </div>
  );
};
