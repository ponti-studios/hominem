import { LOCALES } from './locales.ts';

export type Translator = (msgid: string) => string;

export function createTranslator(language: string): Translator {
  const catalog = LOCALES[language] ?? {};
  return (msgid) => catalog[msgid] ?? msgid;
}
