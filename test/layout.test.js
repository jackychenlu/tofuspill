import assert from 'node:assert/strict';
import { test } from 'node:test';
import { layout } from '../src/layout.js';
import { FONTS, fontAt, rawFont } from './helpers.js';

const near = (actual, expected, by = 1e-3) => assert.ok(Math.abs(actual - expected) < by, `${actual} is not ${expected}`);
const lay = (text, fonts, box, lang = 'en') => layout(text, [].concat(fonts).map(fontAt), { size: 16, ...box }, lang);
const lines = (laid) => laid.lines.map((line) => line.text);

test('widths and heights are the ones stored in the font file', () => {
  for (const [font, text] of [[FONTS.latin, 'New Game 100%'], [FONTS.japanese, '新しいゲーム、始め。'], [FONTS.thai, 'nnn'], [FONTS.korean, '저장']]) {
    const raw = rawFont(font), laid = lay(text, font, { size: 37 });
    near(laid.width, raw.width(text) * 37);
    near(laid.height, (raw.ascent + raw.descent) * 37);
  }
});

test('missing glyphs are exactly the characters absent from the font file', () => {
  const text = '你要不存檔就離開嗎？將會失去進度';
  const raw = rawFont(FONTS.japanese);
  assert.deepEqual(lay(text, FONTS.japanese, {}).missing, Array.from(text).filter((char) => !raw.has(char)));
  assert.deepEqual(lay(text, FONTS.japanese, {}).missing, ['你', '檔', '嗎']);
});

test('fallback fonts fill in, and invisible characters are not missing', () => {
  assert.deepEqual(lay('新 Game', FONTS.latin, {}).missing, ['新']);
  assert.deepEqual(lay('新 Game', [FONTS.latin, FONTS.japanese], {}).missing, []);
  assert.deepEqual(lay('a\u200Bb\u00ADc\u200D\uFEFF', FONTS.latin, {}).missing, []);
  assert.deepEqual(lay('e\u0301', FONTS.latin, {}).missing, []);
  assert.deepEqual(lay('Go 🎮', FONTS.latin, {}).missing, ['🎮']);
});

test('text exactly as wide as its box fits', () => {
  assert.deepEqual(lines(lay('ABCD EFGH', FONTS.latin, { width: 144 })), ['ABCD EFGH']);
  assert.deepEqual(lines(lay('ABCD EFGH', FONTS.latin, { width: 143.9 })), ['ABCD', 'EFGH']);
});

test('a word too long for the box sticks out, or is cut when the engine cuts words', () => {
  assert.deepEqual(lines(lay('An Einstellungen x', FONTS.latin, { width: 80 })), ['An', 'Einstellungen', 'x']);
  const cut = lay('An Einstellungen x', FONTS.latin, { width: 80, breakWords: true });
  assert.deepEqual(lines(cut), ['An', 'Einst', 'ellun', 'gen x']);
  assert.deepEqual(cut.breaks.map((item) => item.rule), ['split-word', 'split-word']);
});

test('line starts and ends at fault are found in the finished layout', () => {
  const laid = lay('這是「甲」，乙。', FONTS.japanese, { width: 48, wrap: 'cjk' }, 'zh-TW');
  assert.deepEqual(lines(laid), ['這是「', '甲」，', '乙。']);
  assert.deepEqual(laid.breaks, [{ rule: 'line-end', text: '「', line: 1 }]);
});

test('typed line breaks and empty lines', () => {
  assert.deepEqual(lines(lay('a\r\n\nb', FONTS.latin, { lineGap: 2 })), ['a', '', 'b']);
  near(lay('a\nb', FONTS.latin, { lineGap: 2 }).height, 34);
  near(lay('a\nb', FONTS.latin, { lineHeight: 30 }).height, 60);
});

test('Arabic letters join, and mixed lines read from the right', () => {
  const alone = lay('ب', FONTS.arabic, {}).width;
  assert.ok(lay('ببب', FONTS.arabic, {}).width < alone * 2.5);
  const [line] = lay('مستوى Level 12', FONTS.arabic, {}, 'ar').lines;
  assert.equal(line.rtl, true);
  const order = line.runs.map((run) => Math.min(...run.glyphs.map((glyph) => glyph.cluster)));
  assert.ok(order[0] > order.at(-1), 'the English words stand to the left of the Arabic one');
  const english = line.runs.find((run) => run.level === 2);
  assert.deepEqual(english.glyphs.map((glyph) => glyph.cluster), [...english.glyphs.map((glyph) => glyph.cluster)].sort((a, b) => a - b));
});

test('Hindi letters combine', () => {
  const laid = lay('क्षि', FONTS.hindi, {}, 'hi');
  assert.deepEqual(laid.missing, []);
  assert.ok(laid.lines[0].runs[0].glyphs.length < 4);
});
