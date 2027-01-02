import { Alert } from 'react-native';

interface PromptOptions {
  keyboard?: 'email-address';
  message?: string;
  value?: string;
}

/** A system prompt for one line of text, with a button for each thing that can be done with it. */
export function promptWithChoices(
  title: string,
  choices: readonly { label: string; onValue: (value: string) => void }[],
  { keyboard, message, value }: PromptOptions = {},
) {
  Alert.prompt(
    title,
    message,
    [
      { text: 'Cancel', style: 'cancel' },
      ...choices.map(({ label, onValue }) => ({
        text: label,
        onPress: (typed?: string) => {
          const trimmed = typed?.trim();
          if (trimmed) {
            onValue(trimmed);
          }
        },
      })),
    ],
    'plain-text',
    value,
    keyboard,
  );
}

export const prompt = (
  title: string,
  action: string,
  onValue: (value: string) => void,
  options?: PromptOptions,
) => promptWithChoices(title, [{ label: action, onValue }], options);

export function confirmRemoval(
  title: string,
  onConfirm: () => void,
  { action = 'Remove', message }: { action?: string; message?: string } = {},
) {
  Alert.alert(title, message, [
    { text: 'Cancel', style: 'cancel' },
    { text: action, style: 'destructive', onPress: onConfirm },
  ]);
}
