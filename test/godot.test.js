// Godot 4.5 laid out every text in cases.js; its answers are in godot/answers.json.
// Set GODOT to a Godot 4 binary to ask it again and to try the exporter.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, cpSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { check, loadConfig } from '../src/index.js';
import { layout } from '../src/layout.js';
import { cases } from './cases.js';
import { askGodot } from './godot/record.js';
import { fontAt, root } from './helpers.js';

const recorded = JSON.parse(readFileSync(join(root, 'test/godot/answers.json'), 'utf8'));
const godot = process.env.GODOT;
const ours = cases.map((item) => layout(item.text, item.fonts.map(fontAt), { ...item, engine: 'godot', lineGap: 3 }, item.lang));

function compare(answers) {
  answers.lines.forEach((lines, i) => {
    const { text, lang, width, size } = cases[i], label = `${lang} ${width} ${size}`;
    assert.deepEqual(ours[i].lines.map((line) => line.text), lines.map((line) => text.slice(line.start, line.end).trimEnd()), label);
    ours[i].lines.forEach((line, k) => {
      // Our width is for the line alone. Godot's keeps the kerning with the letter that went to the next line.
      if (line.text) assert.ok(Math.abs(line.width - lines[k].width) < size * 0.08, `${label}: ${line.text} ${line.width} ${lines[k].width}`);
    });
  });
  answers.labels.forEach(([count, height], i) => assert.deepEqual([ours[i].lines.length, ours[i].height], [count, height], `label ${i}`));
}

test(`the same lines, widths and label heights as Godot ${recorded.version} (${cases.length} layouts)`, () => {
  assert.equal(recorded.exact.length, cases.length);
  compare({ labels: recorded.labels, lines: recorded.exact.map((lines) => lines.map(([start, end, width]) => ({ start, end, width }))) });
});

test('with Godot\'s default hinting, whole-pixel letters move a few breaks', () => {
  const same = recorded.default.filter((lines, i) => JSON.stringify(lines.map(([start, end]) => cases[i].text.slice(start, end).trimEnd())) === JSON.stringify(ours[i].lines.map((line) => line.text)));
  assert.ok(same.length >= cases.length * 0.9, `${same.length} of ${cases.length}`);
});

test('live: Godot gives the same answers now', { skip: !godot && 'set GODOT to run it' }, () => compare(askGodot(godot, true)));

test('live: the exporter writes boxes that tofuspill reads', { skip: !godot && 'set GODOT to run it' }, () => {
  const project = mkdtempSync(join(tmpdir(), 'tofuspill-'));
  cpSync(join(root, 'test/godot-export'), project, { recursive: true });
  for (const font of ['test/fonts/PixelifySans-wght.ttf', 'example/fonts/DotGothic16-Regular.ttf']) cpSync(join(root, font), join(project, 'fonts', font.split('/').at(-1)));
  copyFileSync(join(root, 'exporters/godot/export_boxes.gd'), join(project, 'export_boxes.gd'));
  const run = (...args) => execFileSync(godot, ['--headless', '--path', project, ...args], { encoding: 'utf8', stdio: 'pipe' });
  run('--import');
  assert.match(run('-s', 'export_boxes.gd', '--', join(project, 'boxes.json')), /4 boxes from 1 scenes/);
  const boxes = Object.fromEntries(JSON.parse(readFileSync(join(project, 'boxes.json'), 'utf8')).map((box) => [box.key, box]));
  assert.deepEqual(boxes['menu.title'].font, [{ file: 'fonts/PixelifySans-wght.ttf', axes: { wght: 700 } }, 'fonts/DotGothic16-Regular.ttf']);
  assert.deepEqual([boxes['menu.title'].width, boxes['menu.title'].wrap], [300, 'none']);
  assert.deepEqual([boxes['menu.hint'].size, boxes['menu.hint'].lines, boxes['menu.hint'].lineGap, boxes['menu.hint'].breakWords], [12, 2, 1, true]);
  assert.deepEqual([boxes['menu.start'].width, boxes['menu.start'].height], [180, 32], 'the button\'s padding is taken off');
  assert.deepEqual([boxes['story.intro'].markup, boxes['story.intro'].font], ['bbcode', undefined]);
  writeFileSync(join(project, 'text.csv'), 'keys,ja\nmenu.title,新しいゲームをはじめますか？はい\nmenu.start,Go\nstory.intro,[b]Hi[/b]\n');
  writeFileSync(join(project, 'tofuspill.json'), JSON.stringify({ translations: 'text.csv', fonts: { basic: 'fonts/PixelifySans-wght.ttf' }, defaults: { font: 'basic' }, boxes: ['boxes.json'] }));
  const { results } = check(loadConfig(join(project, 'tofuspill.json')));
  assert.deepEqual(results.map((result) => [result.key, result.problems.map((problem) => problem.check)]), [['menu.title', ['overflow']], ['menu.start', []], ['story.intro', []]]);
});
