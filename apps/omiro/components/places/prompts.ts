import { prompt } from '~/components/ui/prompts';

export const promptForListName = (onName: (name: string) => void) =>
  prompt('New list', 'Create', onName);

export const promptForRename = (current: string, onName: (name: string) => void) =>
  prompt('Rename list', 'Save', onName, { value: current });

export const promptForInvitee = (onEmail: (email: string) => void) =>
  prompt('Invite by email', 'Invite', onEmail, { keyboard: 'email-address' });
