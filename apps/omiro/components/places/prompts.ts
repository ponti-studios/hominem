import { promptForText } from '~/components/ui/prompts';

export { confirmRemoval } from '~/components/ui/prompts';

export const promptForListName = (onName: (name: string) => void) =>
  promptForText('New list', 'Create', onName);

export const promptForRename = (current: string, onName: (name: string) => void) =>
  promptForText('Rename list', 'Save', onName, { value: current });

export const promptForInvitee = (onEmail: (email: string) => void) =>
  promptForText('Invite by email', 'Invite', onEmail, { keyboard: 'email-address' });

/** Clearing the description is allowed, so unlike the others an empty answer is saved. */
export const promptForDescription = (
  current: string | null,
  onDescription: (description: string) => void,
) =>
  promptForText('Description', 'Save', onDescription, { allowEmpty: true, value: current ?? '' });
