// Cuts a markdown reply into pieces that render the same on their own as they do together, so a
// streaming reply only re-renders its last piece. Joining too much only costs time, while cutting
// in the wrong place changes what the reader sees, so anything doubtful stays joined.

// Link definitions, footnotes and raw HTML can reach across the whole reply, including from inside
// lists and quotes.
const SPANS_REPLY =
  /^(?:[ \t>]|(?:[-+*]|\d{1,9}[.)])[ \t])*\[(?:\\.|[^\]\\\n])+\]:|^ {0,3}(?:(?:>|(?:[-+*]|\d{1,9}[.)])[ \t])[ \t]*)*</m;
// A fence can open on the same line as its list marker.
const FENCE = /^([ \t]*(?:(?:[-+*]|\d{1,9}[.)])[ \t]+)*)(`{3,}(?=[^`]*$)|~{3,})/;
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
    // Less indented than its fence, a line either leaves the list item or is still code. Telling
    // which needs a real parser, so give up on splitting.
    if (fence && !empty && content.search(/\S/) < fence.indent) return [text];
    if (!fence && blank && !empty && !CONTINUES.test(content)) {
      blocks.push(block);
      block = '';
    }
    block += line;
    blank = empty && !fence;

    const match = FENCE.exec(content);
    if (!match) continue;
    const [opening, prefix = '', marker = ''] = match;
    if (!fence) fence = { indent: prefix.length, marker };
    else if (
      prefix.trim() === '' &&
      marker.startsWith(fence.marker) &&
      content.slice(opening.length).trim() === ''
    ) {
      if (prefix.length <= Math.max(fence.indent, 3)) fence = undefined;
      // Indented this far it closes a fence in a list item, but is code in any other.
      else if (fence.indent > 0) return [text];
    }
  }
  blocks.push(block);
  return blocks;
}
