import { forwardRef, memo, useCallback, useImperativeHandle, useRef, useState } from 'react';
import type { ComponentProps } from 'react';
import type { TextInputInstance } from 'react-native';

import { TextField } from '~/components/ui/text-field';

export interface NoteTitleInputHandle {
  focus: () => void;
  setText: (text: string) => void;
}

type TextFieldProps = ComponentProps<typeof TextField>;

interface NoteTitleInputProps extends Omit<TextFieldProps, 'value' | 'onChangeText'> {
  initialText: string;
  onChangeText: (text: string) => void;
}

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
