import { useCallback, useState } from 'react';

import { useComposerMessageStore, type ComposerMessageStore } from './useComposerMessageStore';

export const COMPOSER_LINE_HEIGHT = 24;
export const COMPOSER_INPUT_PADDING = 16;
const SECOND_LINE_AT = 44;
const TALL_LINES = 5;
const ALWAYS_FITS = 20;

export function useComposerWrap(messageStore: ComposerMessageStore) {
  const [hasWrapped, setHasWrapped] = useState(false);
  const [isTall, setIsTall] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const isEmpty = useComposerMessageStore(messageStore, (message) => message.length === 0);
  const isShort = useComposerMessageStore(
    messageStore,
    (message) => message.length < ALWAYS_FITS && !message.includes('\n'),
  );

  if (isShort && (hasWrapped || isTall || isExpanded)) {
    setHasWrapped(false);
    setIsTall(false);
    setIsExpanded(false);
  }

  const handleContentHeight = useCallback((height: number) => {
    if (height > SECOND_LINE_AT) {
      setHasWrapped(true);
    }
    setIsTall(height >= COMPOSER_LINE_HEIGHT * TALL_LINES);
  }, []);
  const toggleExpanded = useCallback(() => setIsExpanded((expanded) => !expanded), []);

  return { handleContentHeight, hasWrapped, isEmpty, isExpanded, isTall, toggleExpanded };
}
