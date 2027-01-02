import { useEffect, useRef, useState } from 'react';
import type { StyleProp, TextStyle } from 'react-native';

import { useStyles } from '~/components/theme';
import { TextField } from '~/components/ui/text-field';

/**
 * Text you edit where you read it. It saves when you leave it, and a failed save keeps what was
 * typed. `onSave` resolves once the new value is in `value`, or to false when it did not stick.
 */
export function InlineText({
  label,
  maxLength,
  multiline = false,
  onSave,
  placeholder,
  required = false,
  style,
  testID,
  value,
}: {
  label: string;
  maxLength: number;
  /** Return starts a new line instead of finishing. Long text wraps either way. */
  multiline?: boolean;
  onSave: (value: string) => Promise<boolean>;
  placeholder?: string;
  required?: boolean;
  style?: StyleProp<TextStyle>;
  testID: string;
  value: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const saving = useRef<string | null>(null);
  const styles = useStyles(() => ({
    input: { borderRadius: 0, minHeight: 0, paddingHorizontal: 0, paddingVertical: 0 },
  }));

  async function commit() {
    if (draft === null) {
      return;
    }
    const next = draft.trim();
    if ((required && !next) || (next === value && saving.current === null)) {
      setDraft(null);
      return;
    }
    if (next === saving.current) {
      return;
    }
    saving.current = next;
    const saved = await onSave(next);
    if (saving.current === next) {
      saving.current = null;
    }
    if (saved) {
      // Anything typed since this save started stays put.
      setDraft((current) => (current === draft ? null : current));
    }
  }

  // Closing a sheet unmounts a focused field without blurring it.
  const latestCommit = useRef(commit);
  useEffect(() => {
    latestCommit.current = commit;
  });
  useEffect(
    () => () => {
      void latestCommit.current();
    },
    [],
  );

  return (
    <TextField
      accessibilityLabel={label}
      focusBorder={false}
      maxLength={maxLength}
      multiline
      onBlur={() => {
        void commit();
      }}
      onChangeText={setDraft}
      placeholder={placeholder}
      returnKeyType={multiline ? undefined : 'done'}
      scrollEnabled={false}
      style={[styles.input, style]}
      submitBehavior={multiline ? 'newline' : 'blurAndSubmit'}
      testID={testID}
      value={draft ?? value}
    />
  );
}
