// The characters that each font has to draw: what to pack into a font atlas, or to keep in a smaller font file.
import { basename, extname, join } from 'node:path';
import { isInvisible, splitGraphemes } from './font.js';

const ASCII = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i));

/** Files with the characters of each font, as { path, text, count }. Numbers and names can turn up in any text, so printable ASCII is always there. */
export function characterFiles(results, folder) {
  const sets = new Map(), seen = new Set();
  const add = (fonts, text) => {
    // Today's atlas is not the question here, so ask what the font itself has. An accent can sit in the letter or beside it.
    const forms = [text, text.normalize('NFC'), text.normalize('NFD')].map((form) => Array.from(form).filter((char) => !isInvisible(char)));
    const draws = (font) => forms.find((form) => form.every((char) => font.could(char.codePointAt(0))));
    const font = fonts.find(draws) ?? fonts[0];
    if (!sets.has(font)) sets.set(font, new Set());
    for (const char of draws(font) ?? forms[0]) if (font.could(char.codePointAt(0))) sets.get(font).add(char);
  };
  for (const { fonts, shown } of results) {
    const id = fonts.map((font) => font.id).join();
    if (!seen.has(id)) { seen.add(id); for (const char of ASCII) add(fonts, char); }
    for (const { text } of splitGraphemes(shown)) add(fonts, text);
  }
  const names = new Set();
  return [...sets].filter(([, set]) => set.size).map(([font, set]) => {
    const stem = basename(font.file, extname(font.file));
    let name = stem;
    for (let i = 2; names.has(name.toLowerCase()); i++) name = `${stem}-${i}`;
    names.add(name.toLowerCase());
    return { path: join(folder, `${name}.txt`), count: set.size, text: [...set].sort((a, b) => a.codePointAt(0) - b.codePointAt(0)).join('') };
  });
}
