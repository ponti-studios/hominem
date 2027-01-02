import { Alert } from 'react-native';

function prompt(
  title: string,
  action: string,
  onValue: (value: string) => void,
  { keyboard, value }: { keyboard?: 'email-address'; value?: string } = {},
) {
  Alert.prompt(
    title,
    undefined,
    [
      { text: 'Cancel', style: 'cancel' },
      {
        text: action,
        onPress: (typed?: string) => {
          const trimmed = typed?.trim();
          if (trimmed) {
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

export const promptForListName = (onName: (name: string) => void) =>
  prompt('New list', 'Create', onName);

export const promptForRename = (current: string, onName: (name: string) => void) =>
  prompt('Rename list', 'Save', onName, { value: current });

export const promptForInvitee = (onEmail: (email: string) => void) =>
  prompt('Invite by email', 'Invite', onEmail, { keyboard: 'email-address' });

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
