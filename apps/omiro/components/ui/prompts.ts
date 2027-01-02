import { ActionSheetIOS, Alert } from 'react-native';

interface PromptOptions {
  /** Empty answers are kept as well, for a value that can be cleared. */
  allowEmpty?: boolean;
  keyboard?: 'decimal-pad' | 'email-address' | 'numbers-and-punctuation';
  message?: string;
  value?: string;
}

export function promptForText(
  title: string,
  action: string,
  onValue: (value: string) => void,
  { allowEmpty = false, keyboard, message, value }: PromptOptions = {},
) {
  Alert.prompt(
    title,
    message,
    [
      { text: 'Cancel', style: 'cancel' },
      {
        text: action,
        onPress: (typed?: string) => {
          const trimmed = typed?.trim() ?? '';
          if (trimmed || allowEmpty) {
            onValue(trimmed);
          }
        },
      },
    ],
    'plain-text',
    value,
    keyboard,
  );
}

/** Asks for a value and saves it. When that fails it asks again, with the reason and what was typed. */
export function promptAndSave(
  title: string,
  action: string,
  save: (value: string) => Promise<unknown>,
  options: PromptOptions = {},
) {
  promptForText(
    title,
    action,
    (typed) => {
      void save(typed).catch((error: unknown) =>
        promptAndSave(title, action, save, {
          ...options,
          message: errorMessage(error),
          value: typed,
        }),
      );
    },
    options,
  );
}

export const errorMessage = (error: unknown) =>
  error instanceof Error && error.message ? error.message : 'Try again.';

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

export interface SheetAction {
  destructive?: boolean;
  label: string;
  onPress: () => void;
}

/** A system action sheet. It is off screen before an action runs, so the action may open another. */
export function showActions(actions: readonly SheetAction[], title?: string) {
  ActionSheetIOS.showActionSheetWithOptions(
    {
      cancelButtonIndex: actions.length,
      destructiveButtonIndex: actions.flatMap(({ destructive }, index) =>
        destructive ? [index] : [],
      ),
      options: [...actions.map(({ label }) => label), 'Cancel'],
      title,
    },
    (index) => actions[index]?.onPress(),
  );
}

/** A prompt with one button for each thing that can be done with the typed text. */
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
) => promptForText(title, action, onValue, options);
