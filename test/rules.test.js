import assert from 'node:assert/strict';
import { test } from 'node:test';
import { badBreak, findBreaks } from '../src/rules.js';

const split = (text, wrap, lang, engine) => {
  let last = 0;
  return findBreaks(text, { wrap, engine }, lang).used.map((at) => text.slice(last, last = at)).join('|');
};

test('where each kind of wrapping may break', () => {
  assert.equal(split('「出發」，走。', 'unicode', 'zh-TW'), '「出|發」，|走。');
  assert.equal(split('「出發」，走。', 'cjk', 'zh-TW'), '「|出|發|」|，|走|。');
  assert.equal(split('Go, 前進 now', 'cjk', 'zh-TW'), 'Go, |前|進 |now');
  assert.equal(split('well-known fact', 'unicode', 'en'), 'well-|known |fact');
  assert.equal(split('well-known fact', 'spaces', 'en'), 'well-known |fact');
  assert.equal(split('a b', 'any', 'en'), 'a| |b');
  assert.equal(split('10\u00A0000 km', 'spaces', 'fr'), '10\u00A0000 |km');
  assert.equal(split('a b', 'none', 'en'), 'a b');
});

test('Thai words come from a dictionary', () => {
  assert.equal(split('ออกจากเกม', 'unicode', 'th'), 'ออก|จาก|เกม');
});

test('Godot lets small kana start a line, in Japanese only', () => {
  assert.equal(split('データ', 'unicode', 'ja'), 'デー|タ');
  assert.equal(split('データ', 'unicode', 'ja', 'godot'), 'デ|ー|タ');
  assert.equal(split('データ', 'unicode', 'zh-TW', 'godot'), 'デー|タ');
});

test('what may not stand at the ends of a line', () => {
  const rule = (before, after, options) => badBreak(before, after, options)?.rule;
  for (const mark of '、。，．」』）】！？：；ーっゃッ々・…％') assert.equal(rule('漢', `${mark}字`), 'line-start', mark);
  for (const mark of '「『（【《〈“') assert.equal(rule(`字${mark}`, '漢'), 'line-end', mark);
  assert.equal(rule('Attention', '! Merci'), 'line-start');
  assert.equal(rule('…', '…好'), 'split-pair');
  assert.equal(rule('等—', '—好'), 'split-pair');
  assert.equal(rule('spie', 'len', { allowed: false }), 'split-word');
  assert.equal(rule('字', '漢'), undefined);
  assert.equal(rule('It costs', '.5 gold'), undefined);
});

test('a break typed in the translation is judged more gently', () => {
  const typed = { typed: true };
  assert.equal(badBreak('はい', '、いいえ', typed).rule, 'line-start');
  assert.equal(badBreak('はい「', 'いいえ', typed).rule, 'line-end');
  for (const next of ['……', '・ひとつ', '...', '?!', '']) assert.equal(badBreak('はい', next, typed), undefined, next);
});

test('characters the settings allow', () => {
  assert.equal(badBreak('バ', 'ーサーク', { permit: 'ー' }), undefined);
});
