// Lays a text out in a box the way an engine does: fallback fonts, shaping, wrapping, right-to-left order.
import bidiFactory from 'bidi-js';
import { covers, isInvisible, pickFont, shapeRun, splitGraphemes } from './font.js';
import { badBreak, findBreaks } from './rules.js';

const bidi = bidiFactory();
const EPSILON = 1e-6;
// Unicode script names and the four-letter codes that fonts use.
const SCRIPTS = {
  Latin: 'Latn', Greek: 'Grek', Cyrillic: 'Cyrl', Armenian: 'Armn', Georgian: 'Geor', Arabic: 'Arab', Hebrew: 'Hebr', Syriac: 'Syrc',
  Thaana: 'Thaa', Nko: 'Nkoo', Devanagari: 'Deva', Bengali: 'Beng', Gurmukhi: 'Guru', Gujarati: 'Gujr', Oriya: 'Orya', Tamil: 'Taml',
  Telugu: 'Telu', Kannada: 'Knda', Malayalam: 'Mlym', Sinhala: 'Sinh', Thai: 'Thai', Lao: 'Laoo', Tibetan: 'Tibt', Myanmar: 'Mymr',
  Khmer: 'Khmr', Mongolian: 'Mong', Ethiopic: 'Ethi', Hangul: 'Hang', Han: 'Hani', Hiragana: 'Hira', Katakana: 'Kana', Bopomofo: 'Bopo',
};
const scriptTest = new RegExp(Object.keys(SCRIPTS).map((name) => `(?<${name}>\\p{Script=${name}})`).join('|'), 'u');

function scriptOf(text) {
  const groups = text.match(scriptTest)?.groups;
  return groups && SCRIPTS[Object.keys(groups).find((name) => groups[name])];
}

/** Splits a paragraph into pieces with one font, one script and one direction. */
function itemize(text, fonts, direction) {
  const embedding = bidi.getEmbeddingLevels(text, direction === 'auto' ? undefined : direction);
  const parts = splitGraphemes(text);
  let script;
  // Punctuation and digits belong to the script before them, or to the first script if there is none yet.
  const first = parts.map((part) => scriptOf(part.text)).find(Boolean);
  for (const part of parts) {
    script = scriptOf(part.text) ?? script ?? first;
    part.script = script;
    part.level = embedding.levels[part.start];
    part.font = pickFont(fonts, part.text);
  }
  return { parts, base: embedding.paragraphs[0]?.level ?? 0 };
}

function shapeRange(text, items, start, end, lang) {
  const runs = [];
  for (const part of items.parts) {
    if (part.end <= start || part.start >= end) continue;
    const last = runs.at(-1);
    if (last && last.font === part.font && last.level === part.level && last.script === part.script) last.end = part.end;
    else runs.push({ ...part });
  }
  const shaped = runs.map((run) => ({ ...shapeRun(run.font, text, run.start, run.end, run.level % 2 === 1, lang, run.script), level: run.level }));
  // Reading order to screen order: reverse every stretch at or above each level, highest first (UAX #9, rule L2).
  const levels = shaped.map((run) => run.level);
  for (let level = Math.max(0, ...levels); level > 0; level--) {
    for (let i = 0; i < shaped.length; i++) {
      if (shaped[i].level < level) continue;
      let j = i;
      while (j + 1 < shaped.length && shaped[j + 1].level >= level) j++;
      shaped.splice(i, j - i + 1, ...shaped.slice(i, j + 1).reverse());
      i = j;
    }
  }
  return { runs: shaped, width: shaped.reduce((sum, run) => sum + run.width, 0) };
}

/** Width of the paragraph up to each position. */
function runningWidths({ runs }, length) {
  const widths = new Float64Array(length + 1);
  for (const run of runs) for (const glyph of run.glyphs) widths[glyph.cluster + 1] += glyph.advance;
  for (let i = 1; i <= length; i++) widths[i] += widths[i - 1];
  return widths;
}

/**
 * Lays out `text`. Widths and heights come back in the same unit as `size`.
 * box: { size, width, wrap, breakWords, engine, lineHeight, lineGap, direction, permit }
 */
export function layout(text, fonts, box, lang) {
  const { size, wrap = 'unicode', direction = 'auto', breakWords = false, permit = '', engine } = box;
  // Godot measures the paragraph once and counts every space when it decides what fits, then trims the line.
  const godot = engine === 'godot';
  const limit = box.width === undefined ? Infinity : box.width / size + EPSILON;
  const lines = [], breaks = [], missing = new Map(), unpacked = new Set();
  let offset = 0;

  for (const raw of text.split(/(\r\n|[\n\r\u2028\u2029])/)) {
    if (/^(\r\n|[\n\r\u2028\u2029])$/.test(raw)) { offset += raw.length; continue; }
    const paragraph = raw.replaceAll('\t', ' ');
    const items = itemize(paragraph, fonts, direction);
    const { used, allowed } = findBreaks(paragraph, { wrap, engine }, lang);
    const measure = (from, to) => shapeRange(paragraph, items, from, from + paragraph.slice(from, to).trimEnd().length, lang);
    const running = godot && runningWidths(shapeRange(paragraph, items, 0, paragraph.length, lang), paragraph.length);
    const fits = (from, to, candidate) => (godot ? running[to] - running[from] : candidate.width) <= limit;
    let start = 0, previous = 0;
    do {
      let end = paragraph.length, shaped = measure(start, end);
      if (wrap !== 'none' && !fits(start, end, shaped)) {
        let best;
        for (const position of used) {
          if (position <= start) continue;
          const candidate = measure(start, position);
          if (!fits(start, position, candidate)) { best ??= breakWords ? undefined : { position, candidate }; break; }
          best = { position, candidate };
        }
        if (!best) {
          // One word is wider than the box, and this engine cuts it.
          for (const { end: position } of items.parts) {
            if (position <= start) continue;
            const candidate = measure(start, position);
            if (best && !fits(start, position, candidate)) break;
            best = { position, candidate };
          }
        }
        end = best.position;
        shaped = best.candidate;
      }
      let from = start;
      if (godot && start > 0) from += paragraph.slice(start, end).match(/^\p{Zs}*/u)[0].length;
      if (from > start) shaped = from < end ? measure(from, end) : { runs: [], width: 0 };
      const height = lineMetrics(shaped.runs, fonts, box);
      if (lines.length) {
        const typed = start === 0;
        const before = typed ? lines.at(-1).text : paragraph.slice(previous, start);
        const problem = badBreak(before, paragraph.slice(start), { typed, allowed: allowed.has(start), permit });
        if (problem) breaks.push({ ...problem, line: lines.length });
      }
      const shown = paragraph.slice(from, end).trimEnd();
      lines.push({ start: offset + from, end: offset + from + shown.length, text: shown, rtl: items.base % 2 === 1, width: shaped.width * size, runs: shaped.runs, ...height });
      const out = new Set(); // where characters stand that the font has and its atlas lacks
      for (const part of items.parts) {
        if (!part.font.atlas || part.end <= from || part.start >= end || covers(part.font, part.text)) continue;
        for (const char of part.text) {
          const code = char.codePointAt(0);
          if (isInvisible(char) || part.font.has(code) || !part.font.could(code)) continue;
          unpacked.add(char);
          missing.set(char, (missing.get(char) ?? 0) + 1);
          for (let i = part.start; i < part.end; i++) out.add(i);
        }
      }
      for (const run of shaped.runs) {
        for (const glyph of run.glyphs) {
          if (out.has(glyph.cluster)) glyph.missing = true;
          if (glyph.id !== 0) continue;
          const char = String.fromCodePoint(paragraph.codePointAt(glyph.cluster));
          if (!isInvisible(char)) { glyph.missing = true; missing.set(char, (missing.get(char) ?? 0) + 1); }
        }
      }
      previous = start;
      start = end;
    } while (start < paragraph.length);
    offset += raw.length;
  }

  let y = 0;
  lines.forEach((line, i) => {
    if (i) y += box.lineGap ?? 0;
    line.y = y;
    y += line.height;
  });
  return { lines, breaks, missing: [...missing.keys()], unpacked: [...unpacked], width: Math.max(0, ...lines.map((line) => line.width)), height: y };
}

function lineMetrics(runs, fonts, box) {
  // A Godot Label makes every line as tall as the tallest font in the list, in whole pixels.
  const used = new Set(box.engine === 'godot' ? fonts : [fonts[0], ...runs.map((run) => run.font)]);
  const round = box.engine === 'godot' ? Math.ceil : (value) => value;
  const ascent = round(Math.max(...[...used].map((font) => font.ascent)) * box.size);
  const descent = round(Math.max(...[...used].map((font) => font.descent)) * box.size);
  if (box.lineHeight === undefined) return { height: ascent + descent, baseline: ascent };
  return { height: box.lineHeight, baseline: (box.lineHeight - ascent - descent) / 2 + ascent };
}
