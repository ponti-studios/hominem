import { NativeBadge, NativeButton } from '@ponti-studios/ui/native';
import type { Meta, StoryObj } from '@storybook/react-native';
import { View } from 'react-native';

const meta = { title: 'Kit/Buttons' } satisfies Meta;
export default meta;

export const Variants: StoryObj = {
  render: () => (
    <View style={{ gap: 12 }}>
      <NativeButton label="Primary" onPress={() => {}} />
      <NativeButton label="Secondary" variant="secondary" onPress={() => {}} />
      <NativeButton label="Ghost" variant="ghost" onPress={() => {}} />
      <NativeButton label="Destructive" variant="destructive" onPress={() => {}} />
    </View>
  ),
};

export const Sizes: StoryObj = {
  render: () => (
    <View style={{ gap: 12 }}>
      <NativeButton label="Small" size="small" onPress={() => {}} />
      <NativeButton label="Medium" size="medium" onPress={() => {}} />
      <NativeButton label="Large" size="large" onPress={() => {}} />
    </View>
  ),
};

export const Badges: StoryObj = {
  render: () => (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      <NativeBadge label="Default" />
      <NativeBadge label="Secondary" variant="secondary" />
      <NativeBadge label="Accent" variant="accent" />
      <NativeBadge label="Success" variant="success" />
      <NativeBadge label="Warning" variant="warning" />
      <NativeBadge label="Destructive" variant="destructive" />
    </View>
  ),
};
