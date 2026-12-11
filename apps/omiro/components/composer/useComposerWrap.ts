import { useCallback, useState } from 'react';

import { useComposerMessageStore, type ComposerMessageStore } from './useComposerMessageStore';

export const COMPOSER_LINE_HEIGHT = 24;
// The input's own top and bottom padding.
export const COMPOSER_INPUT_PADDING = 16;
// Anything taller than this is a second line, whether or not the measurement counts the padding.
const SECOND_LINE_AT = 44;
// From this many lines the expand button is worth offering.
const TALL_LINES = 5;
// Short enough to always fit on one line beside the buttons.
const ALWAYS_FITS = 20;

// Whether the text has outgrown one line. It only flips back once the text is short
// again: the stacked input is wider, so re-measuring it there would flip it straight
// back and forth.
export function useComposerWrap(messageStore: ComposerMessageStore) {
  const [hasWrapped, setHasWrapped] = useState(false);
  const [isTall, setIsTall] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const isEmpty = useComposerMessageStore(messageStore, (message) => message.length === 0);
  const isShort = useComposerMessageStore(
    messageStore,
    (message) => message.length < ALWAYS_FITS && !message.includes('\n'),
  );

  // Adjusted during render, so a cleared or sent message snaps back at once.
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
