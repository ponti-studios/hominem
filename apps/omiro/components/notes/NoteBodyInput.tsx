import { forwardRef, memo, useCallback, useImperativeHandle, useRef, useState } from 'react';
import type { TextInputProps } from 'react-native';

import {
  NoteMarkdownInput,
  type NoteMarkdownInputHandle,
} from '~/components/notes/NoteMarkdownInput';

export interface NoteBodyInputHandle {
  focus: () => void;
  /** Replace the text from outside typing: formatting, enhance, undo, a newer saved version. */
  setText: (text: string) => void;
}

interface NoteBodyInputProps extends Omit<
  TextInputProps,
  'value' | 'defaultValue' | 'onChangeText'
> {
  markdownStyle: React.ComponentProps<typeof NoteMarkdownInput>['markdownStyle'];
  /** Read once, when the input mounts. */
  initialText: string;
  onChangeText: (text: string) => void;
}

// The note body keeps its own copy of the text. Typing updates that copy straight away, in a tiny
// component, so a keystroke never waits on the whole editor re-rendering. If the text came from the
// editor's state instead, a slow render would hand the input an older version while newer characters
// were already typed, and those characters would vanish.
export const NoteBodyInput = memo(
  forwardRef<NoteBodyInputHandle, NoteBodyInputProps>(function NoteBodyInput(
    { initialText, onChangeText, ...props },
    ref,
  ) {
    const [text, setText] = useState(initialText);
    const inputRef = useRef<NoteMarkdownInputHandle>(null);

    useImperativeHandle(ref, () => ({ focus: () => inputRef.current?.focus(), setText }), []);

    const handleChangeText = useCallback(
      (next: string) => {
        setText(next);
        onChangeText(next);
      },
      [onChangeText],
    );

    return (
      <NoteMarkdownInput {...props} ref={inputRef} value={text} onChangeText={handleChangeText} />
    );
  }),
);
