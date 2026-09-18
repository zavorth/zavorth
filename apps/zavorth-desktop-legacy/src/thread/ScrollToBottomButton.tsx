import { useCallback, memo } from 'react';
import { IconArrowDown } from '../icons';
import { t } from '../i18n';
import { calmScrollBehavior } from './motion';

interface ScrollToBottomProps {
  containerRef: React.RefObject<HTMLElement | null>;
  visible: boolean;
}

export const ScrollToBottomButton = memo(function ScrollToBottomButton({
  containerRef,
  visible,
}: ScrollToBottomProps) {
  const scrollToBottom = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    el.scrollTo({
      top: el.scrollHeight,
      behavior: calmScrollBehavior(),
    });
  }, [containerRef]);

  return (
    <button
      className={`zvd-scroll-bottom${visible ? '' : ' zvd-scroll-bottom--hidden'}`}
      onClick={scrollToBottom}
      type="button"
      aria-label={t('thread.scrollBottom')}
      title={t('thread.scrollBottom')}
    >
      <IconArrowDown size={18} stroke={2} />
    </button>
  );
});
