import { promptForText } from '~/components/ui/prompts';

export { confirmRemoval } from '~/components/ui/prompts';

export const promptForListName = (onName: (name: string) => void) =>
  promptForText('New list', 'Create', onName);

export const promptForRename = (current: string, onName: (name: string) => void) =>
  promptForText('Rename list', 'Save', onName, { value: current });

export const promptForInvitee = (onEmail: (email: string) => void) =>
  promptForText('Invite by email', 'Invite', onEmail, { keyboard: 'email-address' });
