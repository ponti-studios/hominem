import t from '~/translations';

// Where the address stands, in the hosted login's words: structural hints while it is being typed,
// and the last word only once the same validation the send button uses agrees.
export function emailHint(email: string, valid: boolean): string {
  const hints = t.auth.emailEntry.hints;
  if (!email) {
    return hints.empty;
  }
  if (/\s/.test(email)) {
    return hints.spaces;
  }
  if (!email.includes('@')) {
    return hints.missingAt;
  }
  const domain = email.split('@')[1] ?? '';
  if (!domain) {
    return hints.missingDomain;
  }
  if (!domain.includes('.')) {
    return hints.missingExtension;
  }
  const extension = domain.split('.').pop() ?? '';
  if (extension.length < 2) {
    return hints.shortExtension;
  }
  return valid ? hints.ready : hints.check;
}
