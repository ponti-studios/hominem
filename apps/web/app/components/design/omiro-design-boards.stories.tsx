import type { Meta, StoryObj } from '@storybook/react-vite';

import { CreateNoteBoard } from './boards/create-note-board';
import { HealthBoard } from './boards/health-board';
import { HyperMinimalBoard } from './boards/hyper-minimal-board';

const meta = {
  title: 'Omiro/Design boards',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;

export default meta;

export const HealthRedesign: StoryObj = {
  name: 'Health redesign',
  render: () => <HealthBoard />,
};

export const CreateNoteDirections: StoryObj = {
  name: 'Create note directions',
  render: () => <CreateNoteBoard />,
};

export const HyperMinimalDirections: StoryObj = {
  name: 'Hyper minimal directions',
  render: () => <HyperMinimalBoard />,
};
