export function trimToLastSentence(text: string): string {
  const trimmed = text.trimEnd();
  let end = -1;
  for (const match of trimmed.matchAll(/[.!?]["'”’)\]]*(?=\s|$)/g)) {
    end = match.index + match[0].length;
  }
  return end === -1 ? '' : trimmed.slice(0, end);
}
