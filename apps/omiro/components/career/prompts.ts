import { Alert } from 'react-native';

/** Asks for one line of text. Clearing it and saving hands over an empty string. */
export function promptForText(
  title: string,
  value: string,
  onSave: (typed: string) => void,
  {
    action = 'Save',
    keyboard,
    message,
  }: {
    action?: string;
    keyboard?: 'email-address' | 'phone-pad' | 'url';
    message?: string;
  } = {},
) {
  Alert.prompt(
    title,
    message,
    [
      { text: 'Cancel', style: 'cancel' },
      { text: action, onPress: (typed?: string) => onSave(typed?.trim() ?? '') },
    ],
    'plain-text',
    value,
    keyboard,
  );
}

/** Says what went wrong and offers the same question again, still holding what was typed. */
export function alertWithRetry(title: string, message: string | undefined, onRetry: () => void) {
  Alert.alert(title, message, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Try again', onPress: onRetry },
  ]);
}
