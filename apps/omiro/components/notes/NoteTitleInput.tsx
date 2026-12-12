import { forwardRef, memo, useCallback, useImperativeHandle, useRef, useState } from 'react';
import type { ComponentProps } from 'react';
import type { TextInputInstance } from 'react-native';

import { TextField } from '~/components/ui';

export interface NoteTitleInputHandle {
  focus: () => void;
  /** Replace the text from outside typing, e.g. a newer saved version. */
  setText: (text: string) => void;
}

type TextFieldProps = ComponentProps<typeof TextField>;

interface NoteTitleInputProps extends Omit<TextFieldProps, 'value' | 'onChangeText'> {
  /** Read once, when the input mounts. */
  initialText: string;
  onChangeText: (text: string) => void;
}

// Keeps its own copy of the text for the same reason as NoteBodyInput: a keystroke must not wait on
// the whole editor re-rendering, or an older text lands on top of characters typed since.
export const NoteTitleInput = memo(
  forwardRef<NoteTitleInputHandle, NoteTitleInputProps>(function NoteTitleInput(
    { initialText, onChangeText, ...props },
    ref,
  ) {
    const [text, setText] = useState(initialText);
    const inputRef = useRef<TextInputInstance>(null);

    useImperativeHandle(ref, () => ({ focus: () => inputRef.current?.focus(), setText }), []);

    const handleChangeText = useCallback(
      (next: string) => {
        setText(next);
        onChangeText(next);
      },
      [onChangeText],
    );

    return <TextField {...props} ref={inputRef} value={text} onChangeText={handleChangeText} />;
  }),
);
