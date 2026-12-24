// Which characters are in a font atlas: the fixed set of pictures that a game ships instead of the whole font.
import { readFileSync } from 'node:fs';
import { SetupError } from './errors.js';

const loaded = new Map();

/** The code points in a TextMesh Pro font asset, a BMFont .fnt or a .txt with the characters; undefined when it can add more while the game runs. */
export function readAtlas(file) {
  if (loaded.has(file)) return loaded.get(file);
  let data;
  try { data = readFileSync(file); } catch { throw new SetupError(`cannot read the atlas ${file}`); }
  const codes = /\.asset$/i.test(file) ? fromTextMeshPro(data, file) : /\.txt$/i.test(file) ? fromText(data) : fromBmFont(data, file);
  // Unity plugins for Arabic pack the joined shapes of a letter, not the letter that the text holds.
  for (const code of codes ?? []) if (code >= 0xfb50 && code <= 0xfefc) for (const char of String.fromCodePoint(code).normalize('NFKC')) codes.add(char.codePointAt(0));
  if (codes && !codes.size) throw new SetupError(`${file}: there are no characters in this atlas`);
  loaded.set(file, codes);
  return codes;
}

const numbers = (text, pattern) => new Set(Array.from(text.matchAll(pattern), (match) => Number(match[1])));

function fromTextMeshPro(data, file) {
  const text = data.toString('utf8').replaceAll('\r\n', '\n');
  if (!text.startsWith('%YAML')) throw new SetupError(`${file} is saved as binary. In Unity, set Project Settings > Editor > Asset Serialization to Force Text`);
  // "Dynamic" is 1 and "Dynamic OS" is 2.
  if (/^  m_AtlasPopulationMode: [12]\s*$/m.test(text)) return undefined;
  const table = (name) => text.match(new RegExp(`^  ${name}:\\s*\\n((?:  - .*\\n|    .*\\n)*)`, 'm'))?.[1] ?? '';
  const now = numbers(table('m_CharacterTable'), /^(?:  - |    )m_Unicode: (\d+)/gm);
  if (now.size) return now;
  const old = numbers(table('m_glyphInfoList'), /^(?:  - |    )id: (\d+)/gm); // before version 1.4
  if (!old.size) throw new SetupError(`${file} is not a TextMesh Pro font asset with characters`);
  return old;
}

function fromBmFont(data, file) {
  if (data.toString('latin1', 0, 3) === 'BMF') {
    if (data[3] !== 3) throw new SetupError(`${file}: only version 3 of the binary BMFont format can be read`);
    for (let at = 4; at + 5 <= data.length;) {
      const kind = data[at], size = data.readUInt32LE(at + 1);
      at += 5;
      if (kind === 4 && at + size <= data.length) return new Set(Array.from({ length: Math.floor(size / 20) }, (_, i) => data.readUInt32LE(at + i * 20)));
      at += size;
    }
    throw new SetupError(`${file}: this BMFont file is cut short`);
  }
  const codes = numbers(data.toString('utf8'), /^\s*<?char\s(?:[^\n]*\s)?id="?(\d+)/gm);
  if (!codes.size) throw new SetupError(`${file} is not an atlas. A TextMesh Pro .asset, a BMFont .fnt and a .txt can be read`);
  return codes;
}

function fromText(data) {
  return new Set(Array.from(data.toString('utf8').replace(/^\uFEFF/, ''), (char) => char.codePointAt(0)));
}
