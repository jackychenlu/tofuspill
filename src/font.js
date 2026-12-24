// Fonts: loading, fallback and shaping, all through HarfBuzz.
import { readFileSync } from 'node:fs';
import * as hb from 'harfbuzzjs';
import { readAtlas } from './atlas.js';
import { SetupError } from './errors.js';

const loaded = new Map();
const graphemes = new Intl.Segmenter('en', { granularity: 'grapheme' });
const INVISIBLE = /^[\p{Default_Ignorable_Code_Point}\p{Cc}]$/u;

export function splitGraphemes(text) {
  return Array.from(graphemes.segment(text), (part) => ({ text: part.segment, start: part.index, end: part.index + part.segment.length }));
}

export function loadFont({ file, index = 0, axes = {}, atlas }) {
  const id = JSON.stringify([file, index, axes, ...(atlas ? [atlas] : [])]);
  if (loaded.has(id)) return loaded.get(id);
  let data;
  try { data = readFileSync(file); } catch { throw new SetupError(`cannot read the font ${file}`); }
  if (/^wOF/.test(data.toString('latin1', 0, 4))) throw new SetupError(`${file}: WOFF fonts are compressed. Use the TTF or OTF`);
  const face = new hb.Face(new hb.Blob(data), index);
  if (!face.referenceTable('cmap')?.length) throw new SetupError(`${file} is not a TTF, OTF or TTC font`);
  const known = face.getAxisInfos();
  for (const tag of Object.keys(axes)) if (!known[tag]) throw new SetupError(`${file} has no "${tag}" axis`);
  const font = new hb.Font(face);
  if (Object.keys(axes).length) font.setVariations(Object.entries(axes).map(([tag, value]) => new hb.Variation(tag, value)));
  const head = face.referenceTable('head');
  const upem = (head[18] << 8) | head[19];
  const { ascender, descender } = font.hExtents();
  const inAtlas = atlas && readAtlas(atlas);
  const paths = new Map();
  const coverage = new Map();
  const result = {
    id, file, font, upem, ascent: ascender / upem, descent: -descender / upem,
    atlas: inAtlas && atlas,
    /** Can the font itself draw it, whatever the atlas holds? */
    could(code) {
      if (!coverage.has(code)) coverage.set(code, Boolean(font.glyph(code)));
      return coverage.get(code);
    },
    has: (code) => result.could(code) && (!inAtlas || inAtlas.has(code) || /\p{Zs}/u.test(String.fromCodePoint(code))),
    path(glyph) {
      if (!paths.has(glyph)) paths.set(glyph, font.glyphToPath(glyph));
      return paths.get(glyph);
    },
  };
  loaded.set(id, result);
  return result;
}

export function covers(font, text) {
  const all = (form) => Array.from(form).every((char) =>
    INVISIBLE.test(char) || font.has(char.codePointAt(0)) || (/\p{Zs}/u.test(char) && font.has(32)));
  // An engine that draws from an atlas looks up each character as it is written. It does not join an accent to its letter.
  return all(text) || (!font.atlas && (all(text.normalize('NFC')) || all(text.normalize('NFD'))));
}

/** The first font in the list that can draw the whole grapheme, else the first font. */
export function pickFont(fonts, text) {
  return fonts.find((font) => covers(font, text)) ?? fonts[0];
}

/** Shapes text[start, end) as one run. Positions are in ems; glyphs come back left to right. */
export function shapeRun(font, text, start, end, rtl, lang, script) {
  const buffer = new hb.Buffer();
  buffer.addText(text, start, end - start);
  buffer.guessSegmentProperties();
  if (script) buffer.setScript(script);
  buffer.setDirection(rtl ? hb.Direction.RTL : hb.Direction.LTR);
  buffer.setLanguage(lang);
  hb.shape(font.font, buffer);
  const infos = buffer.getGlyphInfos();
  const positions = buffer.getGlyphPositions();
  let width = 0;
  const glyphs = infos.map(({ codepoint, cluster }, i) => {
    const { xAdvance, xOffset, yOffset } = positions[i];
    const glyph = { id: codepoint, cluster, x: width + xOffset / font.upem, y: yOffset / font.upem, advance: xAdvance / font.upem };
    width += glyph.advance;
    return glyph;
  });
  return { font, glyphs, width };
}

export function isInvisible(char) {
  return INVISIBLE.test(char);
}
