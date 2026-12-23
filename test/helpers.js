import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { loadFont } from '../src/font.js';

export const root = join(import.meta.dirname, '..');
export const fontAt = (path) => loadFont({ file: join(root, path) });
export const FONTS = {
  latin: 'example/fonts/PressStart2P-Regular.ttf', japanese: 'example/fonts/DotGothic16-Regular.ttf',
  thai: 'example/fonts/Sarabun-Regular.ttf', arabic: 'example/fonts/Amiri-Regular.ttf',
  variable: 'test/fonts/PixelifySans-wght.ttf', hindi: 'test/fonts/Hind-Regular.ttf', korean: 'test/fonts/Gugi-Regular.ttf',
};

/** Writes files into a new folder and returns its path. */
export function folder(files) {
  const base = mkdtempSync(join(tmpdir(), 'tofuspill-'));
  for (const [name, content] of Object.entries(files)) {
    mkdirSync(dirname(join(base, name)), { recursive: true });
    writeFileSync(join(base, name), typeof content === 'string' ? content : JSON.stringify(content));
  }
  return base;
}

/** Reads a font's character map and advance widths straight from its bytes, without HarfBuzz. */
export function rawFont(path) {
  const data = readFileSync(join(root, path));
  const tables = {};
  for (let i = 0; i < data.readUInt16BE(4); i++) {
    const at = 12 + i * 16;
    tables[data.toString('latin1', at, at + 4)] = data.readUInt32BE(at + 8);
  }
  const { cmap, hmtx, hhea, head } = tables;
  const glyphs = new Map();
  for (let i = 0; i < data.readUInt16BE(cmap + 2); i++) {
    const sub = cmap + data.readUInt32BE(cmap + 8 + i * 8);
    if (data.readUInt16BE(sub) !== 4) continue;
    const count = data.readUInt16BE(sub + 6) / 2;
    for (let s = 0; s < count; s++) {
      const end = data.readUInt16BE(sub + 14 + s * 2), start = data.readUInt16BE(sub + 16 + count * 2 + s * 2);
      const delta = data.readUInt16BE(sub + 16 + count * 4 + s * 2), rangeAt = sub + 16 + count * 6 + s * 2, range = data.readUInt16BE(rangeAt);
      for (let code = start; code <= end && code !== 0xffff; code++) {
        const raw = range ? data.readUInt16BE(rangeAt + range + (code - start) * 2) : code;
        const glyph = raw && (raw + delta) & 0xffff;
        if (glyph) glyphs.set(code, glyph);
      }
    }
  }
  const metrics = data.readUInt16BE(hhea + 34), upem = data.readUInt16BE(head + 18);
  return {
    has: (char) => glyphs.has(char.codePointAt(0)),
    width: (text) => Array.from(text).reduce((sum, char) => sum + data.readUInt16BE(hmtx + Math.min(glyphs.get(char.codePointAt(0)) ?? 0, metrics - 1) * 4), 0) / upem,
    ascent: data.readInt16BE(hhea + 4) / upem, descent: -data.readInt16BE(hhea + 6) / upem,
  };
}
