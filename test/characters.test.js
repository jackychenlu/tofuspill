import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { readAtlas } from '../src/atlas.js';
import { run } from '../src/cli.js';
import { FONTS, folder, root } from './helpers.js';

function cli(args) {
  const out = [], err = [];
  const code = run(args, { env: {}, print: (text) => out.push(text), complain: (text) => err.push(text) });
  return { code, out: out.join('\n'), err: err.join('\n') };
}
const font = (name) => ['--font', join(root, FONTS[name])];
const codes = (text) => Array.from(text, (char) => char.codePointAt(0));

/** The parts of a TextMesh Pro font asset that matter, in the shape Unity 2021 writes them. */
const asset = (text, mode = 0) => `%YAML 1.1
%TAG !u! tag:unity3d.com,2011:
--- !u!114 &11400000
MonoBehaviour:
  m_Name: Candy SDF
  m_AtlasPopulationMode: ${mode}
  m_GlyphTable:
  - m_Index: 77
    m_Scale: 1
  m_CharacterTable:
${codes(text).map((code) => `  - m_ElementType: 1\n    m_Unicode: ${code}\n    m_GlyphIndex: 3\n    m_Scale: 1`).join('\n')}
  m_AtlasTextures:
  - {fileID: 2800000}
  m_FontFeatureTable:
    m_Unicode: 999
`;

test('without settings, it looks for missing glyphs in every text', () => {
  const base = folder({ 'text.csv': 'keys,zh_TW,ja\na,你好,やあ\nb,新的開始,はじめる\n' });
  const { code, out } = cli([...font('japanese'), join(base, 'text.csv')]);
  assert.equal(code, 1);
  assert.match(out, /text\.csv:2  a  \(zh-TW\)\n  missing-glyph: no glyph for 你 U\+4F60/);
  assert.match(out, /4 texts checked, 1 with problems\. Only missing glyphs were looked for\.\nMissing in zh-TW: 你$/);
  assert.equal(cli([...font('japanese'), '--lang', 'ja', join(base, 'text.csv')]).code, 0);
});

test('several fonts fall back in order, and {lang} works without settings too', () => {
  const base = folder({ 'fr/menu.json': { a: 'Été' }, 'ja/menu.json': { a: 'はい' } });
  assert.equal(cli([...font('latin'), ...font('japanese'), join(base, '{lang}/menu.json')]).code, 0);
  assert.match(cli([...font('latin'), join(base, '{lang}/menu.json')]).out, /2 texts checked, 1 with/);
});

test('--chars writes what each font has to draw, and nothing it cannot', () => {
  const base = folder({ 'text.csv': 'keys,ja\na,"はい, はじめる\\n你"\n' }), chars = join(base, 'chars');
  const { out } = cli([...font('latin'), ...font('japanese'), join(base, 'text.csv'), '--chars', chars]);
  assert.deepEqual(readdirSync(chars).sort(), ['DotGothic16-Regular.txt', 'PressStart2P-Regular.txt']);
  assert.equal(readFileSync(join(chars, 'DotGothic16-Regular.txt'), 'utf8'), 'いじはめる');
  assert.equal(readFileSync(join(chars, 'PressStart2P-Regular.txt'), 'utf8'), codes('').concat(Array.from({ length: 95 }, (_, i) => 32 + i)).map((c) => String.fromCharCode(c)).join(''));
  assert.match(out, /DotGothic16-Regular\.txt \(5\)/);
});

test('two cuts of a font with one name get two files', () => {
  const file = join(root, FONTS.variable);
  const base = folder({
    'text.csv': 'keys,en\na,Hi\nb,Yes\n',
    'tofuspill.json': { translations: 'text.csv', fonts: { thin: { file, axes: { wght: 400 } }, bold: { file, axes: { wght: 700 } } }, boxes: [{ key: 'a', font: 'thin', size: 9 }, { key: 'b', font: 'bold', size: 9 }] },
  });
  cli([join(base, 'tofuspill.json'), '--chars', join(base, 'chars')]);
  assert.deepEqual(readdirSync(join(base, 'chars')).sort(), ['PixelifySans-wght-2.txt', 'PixelifySans-wght.txt']);
});

test('a character that the font has and the atlas lacks is missing', () => {
  const base = folder({ 'text.csv': 'keys,ja\na,はい はいえ\n', 'Candy SDF.asset': asset('はい'), 'dynamic.asset': asset('は', 1), 'all.txt': 'はいえ' });
  const go = (atlas, ...more) => cli([...font('japanese'), '--atlas', join(base, atlas), join(base, 'text.csv'), ...more]);
  const { code, out } = go('Candy SDF.asset', '--report', join(base, 'report.html'), '--chars', join(base, 'chars'));
  assert.equal(code, 1);
  assert.match(out, /missing-glyph: not in the atlas, though the font has it: え U\+3048\n/);
  assert.equal(readFileSync(join(base, 'report.html'), 'utf8').match(/class="tofu"/g).length, 1);
  assert.match(readFileSync(join(base, 'chars/DotGothic16-Regular.txt'), 'utf8'), /いえは$/, 'the list for the next atlas has it');
  assert.equal(go('dynamic.asset').code, 0, 'a dynamic atlas adds characters while the game runs');
  assert.equal(go('all.txt').code, 0);
});

test('the atlas can stand in the settings, and the next font in the list fills its gaps', () => {
  const japanese = join(root, FONTS.japanese);
  const settings = (fonts) => join(folder({
    'text.csv': 'keys,ja\na,はい\n', 'a.txt': 'は', 'b.txt': 'い',
    'tofuspill.json': { translations: 'text.csv', fonts: { main: fonts }, boxes: [{ key: 'a', font: 'main', size: 16 }] },
  }), 'tofuspill.json');
  assert.equal(cli([settings({ file: japanese, atlas: 'a.txt' })]).code, 1);
  assert.equal(cli([settings([{ file: japanese, atlas: 'a.txt' }, { file: japanese, atlas: 'b.txt' }])]).code, 0);
});

test('an accent beside its letter needs a place in the atlas, and joined Arabic counts as its letters', () => {
  const base = folder({ 'fr.json': { a: 'Été' }, 'apart/fr.json': { a: 'E\u0301te\u0301' }, 'ar.json': { a: 'سلام' }, 'fr.txt': 'Été', 'ar.txt': '\uFEB3\uFEFC\uFEE1' });
  assert.equal(cli([...font('latin'), '--atlas', join(base, 'fr.txt'), join(base, 'fr.json')]).code, 0);
  const apart = cli([...font('latin'), '--atlas', join(base, 'fr.txt'), join(base, 'apart/fr.json')]);
  assert.equal(apart.code, 1);
  assert.match(apart.out, /U\+0301/);
  assert.equal(cli([...font('latin'), join(base, 'apart/fr.json')]).code, 0, 'the font itself joins them');
  assert.equal(cli([...font('arabic'), '--atlas', join(base, 'ar.txt'), join(base, 'ar.json')]).code, 0);
});

test('every kind of atlas file is read', () => {
  const binary = (text) => {
    const body = Buffer.concat(codes(text).map((code) => { const b = Buffer.alloc(20); b.writeUInt32LE(code); return b; }));
    const block = (kind, data) => { const head = Buffer.alloc(5); head[0] = kind; head.writeUInt32LE(data.length, 1); return Buffer.concat([head, data]); };
    return Buffer.concat([Buffer.from('BMF\x03'), block(1, Buffer.alloc(9)), block(4, body)]);
  };
  const base = folder({
    'old.asset': '%YAML 1.1\nMonoBehaviour:\n  m_fontInfo:\n    Name: Candy\n  m_glyphInfoList:\n  - id: 65\n    x: 10\n  - id: 66\n    x: 20\n  m_kerningInfo:\n    kerningPairs:\n    - id: 67\n',
    'windows.asset': asset('AB').replaceAll('\n', '\r\n'), 'binary.asset': '\0\0\0', 'empty.asset': '%YAML 1.1\nMonoBehaviour:\n  m_Name: x\n',
    'text.fnt': 'info face="Candy"\nchars count=2\nchar id=65   x=84\nchar id=66 x=1\nkernings count=1\nkerning first=67 second=68\n',
    'xml.fnt': '<font><chars count="2">\n<char id="65" x="1"/>\n<char x="2" id="66"/>\n</chars><kernings><kerning first="67"/></kernings></font>', 'wrong.fnt': 'hello',
  });
  for (const name of ['old.asset', 'windows.asset', 'text.fnt', 'xml.fnt']) assert.deepEqual([...readAtlas(join(base, name))], [65, 66], name);
  for (const [name, message] of [['binary.asset', /Force Text/], ['empty.asset', /not a TextMesh Pro font asset/], ['wrong.fnt', /is not an atlas/], ['gone.txt', /cannot read the atlas/]]) {
    assert.throws(() => readAtlas(join(base, name)), message);
  }
  const file = join(folder({}), 'candy.fnt');
  return import('node:fs').then(({ writeFileSync }) => { writeFileSync(file, binary('AB')); assert.deepEqual([...readAtlas(file)], [65, 66]); });
});

test('wrong use gives one clear line', () => {
  for (const [args, message] of [
    [font('latin'), /name the translation files/], [['a.json', 'b.json'], /name a font with --font/], [['--atlas', 'x.txt'], /--atlas goes with --font/],
    [[...font('latin'), 'nope.csv'], /cannot read nope\.csv/], [[...font('latin'), 'nope/*.csv'], /no translation file matches/],
    [[...font('latin'), '--atlas', 'a.txt', '--atlas', 'b.txt', join(root, 'example/text/menu.csv')], /more of them than fonts/],
  ]) {
    const { code, err } = cli(args);
    assert.equal(code, 2);
    assert.match(err, message);
  }
});
