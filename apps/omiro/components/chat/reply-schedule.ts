// Only enhance a complete trailing list. Leave mixed content, code, and rich
// Markdown in the original renderer so nothing in the answer is concealed.
const range =
  /^(?:[-*] +)?(?:\*\*)?((?:[01]?\d|2[0-3]):[0-5]\d) *(?:–|—|-) *((?:[01]?\d|2[0-3]):[0-5]\d)(?:\*\*)?(?: *[:—–-])? +([^*_`[<>]+)$/;
export function parseReplySchedule(content: string) {
  if (content.includes('```') || content.includes('~~~')) {
    return null;
  }
  const lines = content.trimEnd().split(/\r\n?|\n/);
  const first = lines.findIndex((line) => range.test(line));
  if (first < 0) {
    return null;
  }
  const rows = [];
  let reason = '';
  for (const line of lines.slice(first)) {
    if (!line.trim()) {
      continue;
    }
    if (reason) {
      return null;
    }
    const match = range.exec(line);
    if (match) {
      if (line.includes('**') && line.split('**').length !== 3) {
        return null;
      }
      rows.push({ time: match[1] + ' – ' + match[2], activity: match[3] });
      continue;
    }
    const why = /^(?:Why this time:|\*\*Why this time:\*\*|\*\*Why this time\*\*:) +(.+)$/i.exec(
      line,
    );
    if (!why) {
      return null;
    }
    reason = why[1];
  }
  return rows.length >= 2
    ? { intro: lines.slice(0, first).join('\n').trimEnd(), rows, reason }
    : null;
}
