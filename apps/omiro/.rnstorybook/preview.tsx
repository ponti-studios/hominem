import { NativeThemeProvider } from '@ponti-studios/ui/native';
import type { Preview } from '@storybook/react-native';
import { View } from 'react-native';

const preview: Preview = {
  decorators: [
    (Story) => (
      <NativeThemeProvider colorPreference="light">
        <View style={{ flex: 1, justifyContent: 'center', padding: 20 }}>
          <Story />
        </View>
      </NativeThemeProvider>
    ),
  ],
};

export default preview;
