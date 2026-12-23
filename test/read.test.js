import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import { readTranslations } from '../src/read.js';
import { folder } from './helpers.js';

const read = (name, content, options) => readTranslations(join(folder({ [name]: content }), name), options, name)
  .map(({ key, lang, text, line }) => [key, lang, text, line]);

test('Godot CSV: quotes, commas, real and written line breaks, underscore columns', () => {
  assert.deepEqual(read('a.csv', '\uFEFFkeys,en,zh_TW,_notes\r\nA,"Hi, ""you""\nthere",你好\\n再見,x\r\nB,,好,\r\n'), [
    ['A', 'en', 'Hi, "you"\nthere', 2], ['A', 'zh-TW', '你好\n再見', 2], ['B', 'zh-TW', '好', 4],
  ]);
  assert.deepEqual(read('a.csv', 'keys,en\nA,x\\ny', { escapes: false }), [['A', 'en', 'x\\ny', 2]]);
});

test('Unity CSV: names with the code in brackets, and an Id column that is not Indonesian', () => {
  assert.deepEqual(read('a.csv', 'Key,Id,Shared Comments,English(en),Chinese (Traditional)(zh-TW)\nA,12,note,Hi,你好\n'), [['A', 'en', 'Hi', 2], ['A', 'zh-TW', '你好', 2]]);
});

test('semicolon and tab files, renamed columns, other key column', () => {
  assert.deepEqual(read('a.csv', 'key;de;fr\nA;x,y;z\n'), [['A', 'de', 'x,y', 2], ['A', 'fr', 'z', 2]]);
  assert.deepEqual(read('a.tsv', 'German\tName\nx\tA\n', { keyColumn: 'Name', columns: { German: 'de' } }), [['A', 'de', 'x', 2]]);
});

test('JSON: nested keys, every language in one file, language from the file or folder name', () => {
  assert.deepEqual(read('ja.json', { menu: { quit: 'おわる', list: ['a', 'b'] }, n: 3 }), [['menu.quit', 'ja', 'おわる', undefined], ['menu.list.0', 'ja', 'a', undefined], ['menu.list.1', 'ja', 'b', undefined]]);
  assert.deepEqual(read('all.json', { en: { a: 'x' }, pt_BR: { a: 'y' } }), [['a', 'en', 'x', undefined], ['a', 'pt-BR', 'y', undefined]]);
  assert.deepEqual(readTranslations(join(folder({ 'ko/ui.json': { a: 'x' } }), 'ko/ui.json')).map((entry) => entry.lang), ['ko']);
});

test('PO: joined strings, escapes, plurals, context, fuzzy and old entries', () => {
  const po = String.raw`msgid ""
msgstr ""
"Language: pl\n"

#: ui.gd:4
msgctxt "menu"
msgid "A"
msgstr ""
"one \"q\"\n"
"two"
#, fuzzy
msgid "B"
msgstr "skipped"
msgid "%d coin"
msgid_plural "%d coins"
msgstr[0] "moneta"
msgstr[1] "monety"

msgid "empty"
msgstr ""

#~ msgid "old"
#~ msgstr "old"
`;
  assert.deepEqual(read('x.po', po), [['A', 'pl', 'one "q"\ntwo', 8], ['%d coin', 'pl', 'moneta', 16], ['%d coin', 'pl', 'monety', 16]]);
});

test('files that cannot be read say why', () => {
  assert.throws(() => read('a.csv', 'keys,en\nA,"open'), /quote opened on line 2/);
  assert.throws(() => read('a.csv', 'keys,Name\nA,x'), /no column is named after a language/);
  assert.throws(() => read('strings.json', { a: 'x' }), /cannot tell its language/);
  assert.throws(() => read('de.po', 'msgid "a"\nhello'), /de\.po:2: this is not a PO line/);
  assert.throws(() => read('a.xliff', ''), /only CSV, TSV, JSON and PO/);
});
