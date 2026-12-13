// Cuts a reply into pieces to speak while the model is still writing it. Each piece becomes one
// speech request, so the voice can start after the first sentence instead of after the last.
//
// Tuning, all in characters:
// - The first piece goes out early (a sentence of at least FIRST_MIN) because it decides how
//   soon the listener hears anything.
// - Later pieces are whole sentences of at least MIN, so a run of one-word sentences doesn't
//   become a run of tiny clips, each with its own request and its own start-up pause.
// - A sentence longer than MAX is cut at its last comma or space so one clip never gets huge.
const FIRST_MIN = 25;
const MIN = 80;
const MAX = 300;

// A full stop after one of these isn't the end of a sentence.
const ABBREVIATIONS = new Set([
  'mr',
  'mrs',
  'ms',
  'dr',
  'prof',
  'sr',
  'jr',
  'st',
  'vs',
  'etc',
  'e.g',
  'i.e',
  'no',
  'approx',
]);

function endsSentence(text: string, index: number): boolean {
  const mark = text[index];
  if (mark !== '.' && mark !== '!' && mark !== '?' && mark !== '\n') return false;
  if (mark === '\n') return true;
  const next = text[index + 1];
  // Needs the character after it, so "3.5" or "example.com" never split. The caller waits for more
  // text when this is the last character so far.
  if (next === undefined || !/\s/.test(next)) return false;
  if (mark !== '.') return true;
  const word = /([A-Za-z.]+)$/.exec(text.slice(0, index))?.[1]?.toLowerCase() ?? '';
  return !ABBREVIATIONS.has(word) && !/^[a-z]$/.test(word);
}

export class SentenceChunker {
  private buffer = '';
  private sent = 0;

  // Adds newly arrived text and returns any pieces that are ready to speak.
  push(delta: string): string[] {
    this.buffer += delta;
    const ready: string[] = [];
    for (;;) {
      const cut = this.findCut();
      if (cut === null) break;
      const piece = this.buffer.slice(0, cut).trim();
      this.buffer = this.buffer.slice(cut);
      if (piece) {
        ready.push(piece);
        this.sent += 1;
      }
    }
    return ready;
  }

  // The model is done: whatever is left is the last piece.
  flush(): string[] {
    const rest = this.buffer.trim();
    this.buffer = '';
    if (!rest) return [];
    this.sent += 1;
    return [rest];
  }

  private findCut(): number | null {
    const min = this.sent === 0 ? FIRST_MIN : MIN;
    for (let index = 0; index < this.buffer.length; index++) {
      if (index + 1 >= min && endsSentence(this.buffer, index)) return index + 1;
      if (index + 1 >= MAX) {
        const window = this.buffer.slice(0, index + 1);
        const at = Math.max(
          window.lastIndexOf(', '),
          window.lastIndexOf('; '),
          window.lastIndexOf(' '),
        );
        return at > min ? at + 1 : index + 1;
      }
    }
    return null;
  }
}
