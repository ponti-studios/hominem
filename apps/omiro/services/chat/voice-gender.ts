export type Gender = 'f' | 'm';

/** ♀ and ♂ with the text selector, so iOS draws the plain glyph and not the emoji. */
export const GENDER_SYMBOL: Record<Gender, string> = { f: '♀︎', m: '♂︎' };
/** Male and female together: all voices. */
export const ALL_SYMBOL = '\u26A5\uFE0E';
export const GENDER_NAME: Record<Gender, string> = { f: 'Female', m: 'Male' };

// Gemini: Google's own list, https://docs.cloud.google.com/text-to-speech/docs/gemini-tts
const gemini: Record<string, Gender> = {
  Achernar: 'f',
  Achird: 'm',
  Algenib: 'm',
  Algieba: 'm',
  Alnilam: 'm',
  Aoede: 'f',
  Autonoe: 'f',
  Callirrhoe: 'f',
  Charon: 'm',
  Despina: 'f',
  Enceladus: 'm',
  Erinome: 'f',
  Fenrir: 'm',
  Gacrux: 'f',
  Iapetus: 'm',
  Kore: 'f',
  Laomedeia: 'f',
  Leda: 'f',
  Orus: 'm',
  Pulcherrima: 'f',
  Puck: 'm',
  Rasalgethi: 'm',
  Sadachbia: 'm',
  Sadaltager: 'm',
  Schedar: 'm',
  Sulafat: 'f',
  Umbriel: 'm',
  Vindemiatrix: 'f',
  Zephyr: 'f',
  Zubenelgenubi: 'm',
};

const byName: Record<string, Gender> = gemini;

/** Kokoro puts it in the id ("af_heart"); Gemini is looked up by name. */
export function genderOf(id: string, name: string): Gender | null {
  const kokoro = /^[abefhijpz]([fm])_/.exec(id);
  if (kokoro) {
    return kokoro[1] === 'f' ? 'f' : 'm';
  }
  return byName[name] ?? null;
}
