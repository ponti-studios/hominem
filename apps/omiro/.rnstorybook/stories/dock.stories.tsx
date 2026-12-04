import { NativeDock } from '@ponti-studios/ui/native';
import type { Meta, StoryObj } from '@storybook/react-native';
import { useState } from 'react';
import { Text, View } from 'react-native';

import AppIcon from '~/components/ui/icon';

const meta = { title: 'Navigation/Dock' } satisfies Meta;
export default meta;

const DESTINATIONS = [
  { key: 'chats', label: 'Chats', icon: <AppIcon name="bubble.left" size={20} /> },
  { key: 'notes', label: 'Notes', icon: <AppIcon name="note.text" size={20} /> },
  { key: 'tasks', label: 'Tasks', icon: <AppIcon name="checkmark.circle" size={20} /> },
  { key: 'finance', label: 'Finance', icon: <AppIcon name="creditcard" size={20} /> },
];

/** Storybook's own panel covers the bottom of the canvas, so lift the dock clear of it. */
const PANEL_CLEARANCE = 96;

function InteractiveDock({ withSearch = false }: { withSearch?: boolean }) {
  const [active, setActive] = useState('chats');
  const [selected, setSelected] = useState('chats');

  const items = DESTINATIONS.map((item) => ({ ...item, active: item.key === active }));

  return (
    <View style={{ flex: 1 }}>
      <Text style={{ textAlign: 'center', marginTop: 24 }}>Tapped: {selected}</Text>
      <View style={{ flex: 1, justifyContent: 'flex-end' }}>
        <NativeDock
          items={items}
          bottomInset={PANEL_CLEARANCE}
          onSelect={(key) => {
            setActive(key);
            setSelected(key);
          }}
          search={
            withSearch
              ? {
                  icon: <AppIcon name="magnifyingglass" size={20} />,
                  onPress: () => setSelected('search'),
                }
              : undefined
          }
        />
      </View>
    </View>
  );
}

export const Idle: StoryObj = { render: () => <InteractiveDock /> };

export const WithSearch: StoryObj = { render: () => <InteractiveDock withSearch /> };
