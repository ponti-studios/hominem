import { Alert } from 'react-native';

export function promptForListName(onName: (name: string) => void) {
  Alert.prompt('New list', undefined, [
    { text: 'Cancel', style: 'cancel' },
    {
      text: 'Create',
      onPress: (value?: string) => {
        const name = value?.trim();
        if (name) {
          onName(name);
        }
      },
    },
  ]);
}
