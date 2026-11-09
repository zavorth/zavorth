import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  $remoteHandoverState,
  generateRemoteHandover,
} from '@/store/remote-handover';

import { RemoteHandoverModal } from './RemoteHandoverModal';

describe('RemoteHandoverModal', () => {
  beforeEach(() => {
    $remoteHandoverState.set({
      isOpen: false,
      activeHandover: null,
    });
  });

  it('renders nothing when closed', () => {
    const { container } = render(<RemoteHandoverModal />);
    expect(container.firstChild).toBeNull();
  });

  it('renders handover URL and controls when open', () => {
    generateRemoteHandover('session_123');

    render(<RemoteHandoverModal />);

    expect(screen.getByText('Remote Session Handover')).toBeDefined();
    expect(screen.getByText(/companion\.zavorth\.app\/session\/session_123/)).toBeDefined();
    expect(screen.getByText('Copy')).toBeDefined();
    expect(screen.getByText('Regenerate Link')).toBeDefined();
  });

  it('closes modal when Done is clicked', () => {
    generateRemoteHandover('session_123');
    render(<RemoteHandoverModal />);

    const doneButton = screen.getByText('Done');
    fireEvent.click(doneButton);

    expect($remoteHandoverState.get().isOpen).toBe(false);
  });
});
