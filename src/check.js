// Runs every text through its boxes and collects the problems.
import { loadFont } from './font.js';
import { layout } from './layout.js';

const PLACEHOLDER = /\{\{?[\w.:,# -]*\}\}?|%(?:\d+\$)?[-+0]*\d*(?:\.\d+)?[sdifxu](?![\p{L}])|\$\{\w+\}/u;

const BBCODE = 'b|i|u|s|code|char|p|center|left|right|fill|indent|url|hint|font|font_size|opentype_features|otf|dropcap|lang|table|cell|ul|ol|color|bgcolor|fgcolor|outline_size|outline_color|wave|tornado|shake|fade|rainbow|pulse';
const BBCODE_TAG = new RegExp(`\\[/?(?:${BBCODE})(?:[ =][^\\]]*)?\\]|\\[img[^\\]]*\\].*?\\[/img\\]`, 'gi');

export function stripMarkup(text, kind) {
  if (kind === 'html') return text.replace(/<br\s*\/?>/gi, '\n').replace(/<\/?[a-z][^<>]*>|<#[0-9a-f]{3,8}>/gi, '');
  if (kind === 'bbcode') return text.replace(BBCODE_TAG, '').replace(/\[(br|lb|rb)\]/gi, (_, name) => ({ br: '\n', lb: '[', rb: ']' })[name.toLowerCase()]);
  return text;
}

export function fillSamples(text, samples) {
  const names = Object.keys(samples).filter(Boolean).sort((a, b) => b.length - a.length);
  if (!names.length) return text;
  const pattern = new RegExp(names.map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'g');
  return text.replace(pattern, (name) => String(samples[name]));
}

const px = (value) => String(+value.toFixed(1));

export function check({ entries, boxes, ignore = [], samples = {}, markup = 'none', permit = '', source, only }) {
  const results = [];
  const unboxed = new Set();
  const originals = new Map(entries.filter((entry) => entry.lang === source).map((entry) => [entry.key, entry.text]));
  let ignored = 0;
  for (const entry of entries) {
    if (only && !only.includes(entry.lang)) continue;
    const holding = boxes.filter((box) => box.holds(entry.key));
    if (!holding.length) unboxed.add(entry.key);
    for (const holder of holding) {
      const box = { ...holder.forLang(entry.lang), permit };
      const fonts = holder.fontsFor(entry.lang).map(loadFont);
      const text = fillSamples(stripMarkup(entry.text, box.markup ?? markup), samples);
      const laid = layout(text, fonts, box, entry.lang);
      const problems = findProblems(laid, box, text, fonts, entry.lang)
        .map((problem) => ({ ...problem, key: entry.key, lang: entry.lang }))
        .filter((problem) => !(ignore.some((rule) => rule(problem)) && ++ignored));
      results.push({
        ...entry, box, fonts, name: holder.name, shown: text, laid, problems,
        original: originals.get(entry.key), unfilled: text.match(PLACEHOLDER)?.[0],
      });
    }
  }
  return { results, unboxed: [...unboxed], ignored };
}

function findProblems(laid, box, text, fonts, lang) {
  const problems = [];
  if (laid.missing.length) {
    const list = (chars) => {
      const codes = chars.map((char) => `${/[\p{M}\p{Z}]/u.test(char) ? '' : `${char} `}U+${char.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}`);
      return `${codes.slice(0, 8).join(', ')}${codes.length > 8 ? ` and ${codes.length - 8} more` : ''}`;
    };
    const none = laid.missing.filter((char) => !laid.unpacked.includes(char));
    const message = [none.length && `no glyph for ${list(none)}`, laid.unpacked.length && `not in the atlas, though the font has it: ${list(laid.unpacked)}`].filter(Boolean).join('; ');
    problems.push({ check: 'missing-glyph', message, chars: laid.missing });
  }
  const spills = spillsOf(laid, box);
  if (spills.length) {
    const fit = largestFit(text, fonts, box, lang);
    problems.push({ check: 'overflow', message: spills.join('; ') + (fit ? `. It fits at size ${fit}` : ''), fit });
  }
  for (const { rule, text: mark, line } of laid.breaks) {
    const message = {
      'line-start': `line ${line + 1} starts with ${mark}`,
      'line-end': `line ${line} ends with ${mark}`,
      'split-pair': `${mark} is split between lines ${line} and ${line + 1}`,
      'split-word': `a word is cut between lines ${line} and ${line + 1}: ${mark}`,
      'not-allowed': `lines ${line} and ${line + 1} break where no break is allowed: ${mark}`,
    }[rule];
    problems.push({ check: 'bad-break', message, rule, line });
  }
  return problems;
}

const over = (value, limit) => limit !== undefined && value > limit + 0.01;

function spillsOf(laid, box) {
  const spills = [];
  if (over(laid.width, box.width)) spills.push(`${px(laid.width)} wide in a box ${px(box.width)} wide`);
  if (box.lines && laid.lines.length > box.lines) spills.push(`${laid.lines.length} lines where ${box.lines} fit${box.lines === 1 ? 's' : ''}`);
  else if (over(laid.height, box.height)) spills.push(`${px(laid.height)} tall in a box ${px(box.height)} tall`);
  return spills;
}

/** The largest whole font size at which nothing spills, down to half the size asked for. */
function largestFit(text, fonts, box, lang) {
  for (let size = Math.ceil(box.size) - 1; size >= box.size / 2; size--) {
    const smaller = { ...box, size, lineHeight: box.lineHeight && (box.lineHeight * size) / box.size };
    if (!spillsOf(layout(text, fonts, smaller, lang), smaller).length) return size;
  }
  return undefined;
}
