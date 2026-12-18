import { forwardRef, memo, useCallback, useImperativeHandle, useRef, useState } from 'react';
import type { TextInputProps } from 'react-native';

import {
  NoteMarkdownInput,
  type NoteMarkdownInputHandle,
} from '~/components/notes/NoteMarkdownInput';

export interface NoteBodyInputHandle {
  focus: () => void;
  setText: (text: string) => void;
}

interface NoteBodyInputProps extends Omit<
  TextInputProps,
  'value' | 'defaultValue' | 'onChangeText'
> {
  markdownStyle: React.ComponentProps<typeof NoteMarkdownInput>['markdownStyle'];
  initialText: string;
  onChangeText: (text: string) => void;
}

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
