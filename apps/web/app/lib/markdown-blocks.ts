// Cuts a markdown reply into pieces that render the same on their own as they do together, so a
// streaming reply only re-renders its last piece. Joining too much only costs time, while cutting
// in the wrong place changes what the reader sees, so anything doubtful stays joined.

// Link definitions, footnotes and raw HTML can reach across the whole reply.
const SPANS_REPLY = /^ {0,3}(?:\[[^\]\n]+\]:|<)/m;
const FENCE = /^([ \t]*)(`{3,}(?=[^`]*$)|~{3,})/;
// An indented line or another list item can continue what came before the blank line.
const CONTINUES = /^(?:[ \t]|[-+*](?:[ \t]|$)|\d{1,9}(?:[.)](?:[ \t]|$)|$))/;

export function splitMarkdownBlocks(text: string): string[] {
  if (SPANS_REPLY.test(text)) return [text];
  const blocks: string[] = [];
  let block = '';
  let fence: { indent: number; marker: string } | undefined;
  let blank = false;
  for (const line of text.split(/(?<=\n)/)) {
    const content = line.replace(/\r?\n$/, '');
    const empty = content.trim() === '';
    // An indented fence ends with its list item, at the first line indented less than it.
    if (fence && !empty && content.search(/\S/) < fence.indent) fence = undefined;
    if (!fence && blank && !empty && !CONTINUES.test(content)) {
      blocks.push(block);
      block = '';
    }
    block += line;
    blank = empty && !fence;

    const match = FENCE.exec(content);
    if (!match) continue;
    const [opening, indent = '', marker = ''] = match;
    if (!fence) fence = { indent: indent.length, marker };
    else if (marker.startsWith(fence.marker) && content.slice(opening.length).trim() === '') {
      fence = undefined;
    }
  }
  blocks.push(block);
  return blocks;
}
