import { NativeDock } from '@ponti-studios/ui/native';
import type { Meta, StoryObj } from '@storybook/react-native';
import { View } from 'react-native';

import AppIcon from '~/components/ui/icon';

const meta = { title: 'Navigation/Dock' } satisfies Meta;
export default meta;

const items = [
  { key: 'chats', label: 'Chats', icon: <AppIcon name="bubble.left" size={20} />, active: true },
  { key: 'notes', label: 'Notes', icon: <AppIcon name="note.text" size={20} /> },
  { key: 'tasks', label: 'Tasks', icon: <AppIcon name="checkmark.circle" size={20} /> },
  { key: 'finance', label: 'Finance', icon: <AppIcon name="creditcard" size={20} /> },
];

export const Idle: StoryObj = {
  render: () => (
    <View style={{ flex: 1, justifyContent: 'flex-end' }}>
      <NativeDock items={items} onSelect={() => {}} />
    </View>
  ),
};

export const WithSearch: StoryObj = {
  render: () => (
    <View style={{ flex: 1, justifyContent: 'flex-end' }}>
      <NativeDock
        items={items}
        onSelect={() => {}}
        search={{ icon: <AppIcon name="magnifyingglass" size={20} />, onPress: () => {} }}
      />
    </View>
  ),
};
