// A reply with a card says little, because the card already shows the detail. Asking the model
// wasn't enough, so the limit is held here, for the live text and the saved text alike.
export const MAX_CARD_REPLY_SENTENCES = 3;

// Punctuation before a space ends a sentence, so "£938.66" doesn't. So does a line without any.
const SENTENCE_END = /[.!?…]+(?=\s)|[^.!?…\s](?=\n)/g;

/** `text` cut after the sentence limit, counting from `from`. */
export function cutReply(text: string, from: number): string {
  let sentences = 0;
  for (const end of text.slice(from).matchAll(SENTENCE_END)) {
    sentences += 1;
    if (sentences === MAX_CARD_REPLY_SENTENCES) {
      return text.slice(0, from + end.index + end[0].length);
    }
  }
  return text;
}

export function createReplyLimit(initialText = '') {
  let text = initialText;
  let sent = text.length;
  // Where counting starts: the text length when the first card was promised.
  let from: number | null = null;

  return {
    arm() {
      from ??= text.length;
    },
    /** A retried model turn starts the reply over. */
    restart() {
      text = '';
      sent = 0;
      if (from !== null) from = 0;
    },
    /** The part of a new piece of text that may still be shown. */
    push(delta: string): string {
      text += delta;
      const end = from === null ? text.length : Math.max(sent, cutReply(text, from).length);
      const shown = text.slice(sent, end);
      sent = end;
      return shown;
    },
    apply(reply: string): string {
      return from === null ? reply : cutReply(reply, from);
    },
  };
}
