import { useCallback, useRef, useState } from 'react';

import { applyFormatCommand } from '~/components/notes/note-formatting';
import type { FormatCommand, TextSelection } from '~/components/notes/note-formatting';

export function useNoteFormatting() {
  const selectionRef = useRef<TextSelection>({ start: 0, end: 0 });
  const hasKnownSelectionRef = useRef(false);
  const [controlledSelection, setControlledSelection] = useState<TextSelection | undefined>(
    undefined,
  );

  const onSelectionChange = useCallback(
    (e: { nativeEvent: { selection: { start: number; end: number } } }) => {
      selectionRef.current = e.nativeEvent.selection;
      hasKnownSelectionRef.current = true;
      setControlledSelection(undefined);
    },
    [],
  );

  const onFocus = useCallback((content: string) => {
    if (!hasKnownSelectionRef.current) {
      selectionRef.current = { start: content.length, end: content.length };
    }
  }, []);

  const applyFormat = useCallback((content: string, command: FormatCommand) => {
    const result = applyFormatCommand(content, selectionRef.current, command);
    setControlledSelection(result.selection);
    return result.text;
  }, []);

  return {
    onSelectionChange,
    onFocus,
    applyFormat,
    controlledSelection,
  };
}
