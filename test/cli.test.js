import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { run } from '../src/cli.js';
import { FONTS, folder, root } from './helpers.js';

function cli(args, env = {}) {
  const out = [], err = [];
  const code = run(args, { env, print: (text) => out.push(text), complain: (text) => err.push(text) });
  return { code, out: out.join('\n'), err: err.join('\n') };
}

function project(settings, files = {}) {
  const base = folder({
    'text.csv': 'keys,en,fr\nmenu.new,New,Nouvelle partie\nmenu.quit,Quit,Quitter\n',
    ...files,
    'tofuspill.json': {
      translations: 'text.csv', fonts: { main: join(root, FONTS.latin) },
      boxes: [{ name: 'Button', match: 'menu.*', font: 'main', size: 16, width: 120, lines: 1, wrap: 'none' }], ...settings,
    },
  });
  return join(base, 'tofuspill.json');
}

test('the example finds the problems the README shows', () => {
  const json = join(folder({}), 'out.json');
  const { code } = cli([join(root, 'example/tofuspill.json'), '--json', json]);
  const { checked, problems } = JSON.parse(readFileSync(json, 'utf8'));
  assert.equal(code, 1);
  assert.equal(checked, 45);
  assert.deepEqual(problems.map((problem) => `${problem.lang} ${problem.key} ${problem.check}`), [
    'de menu.start overflow', 'fr menu.start overflow', 'de menu.settings overflow', 'zh-TW dialog.quit missing-glyph',
    'fr item.potion bad-break', 'ja story.castle bad-break',
  ]);
});

test('exit codes, --fail-on, --lang and a size that fits', () => {
  const file = project();
  const { code, out } = cli([file]);
  assert.equal(code, 1);
  assert.match(out, /text\.csv:2  menu\.new  \(fr, Button\)\n  overflow: 240 wide in a box 120 wide\. It fits at size 8\n/);
  assert.match(out, /4 texts checked, 1 with problems/);
  assert.equal(cli([file, '--fail-on', 'missing-glyph,bad-break']).code, 0);
  assert.equal(cli([file, '--fail-on', 'none']).code, 0);
  assert.equal(cli([file, '--lang', 'en']).code, 0);
});

test('boxes per language, ignored problems, allowed line starts', () => {
  const box = { name: 'Button', match: 'menu.*', font: 'main', size: 16, width: 120, lines: 1, wrap: 'none' };
  assert.equal(cli([project({ boxes: [{ ...box, langs: { fr: { size: 8 } } }] })]).code, 0);
  const ignored = cli([project({ ignore: [{ key: 'menu.new', lang: 'fr', check: 'overflow', why: 'redrawn by hand' }] })]);
  assert.equal(ignored.code, 0);
  assert.match(ignored.out, /1 problem ignored/);
  const japanese = (more) => project({
    fonts: { main: join(root, FONTS.japanese) }, boxes: [{ key: 'a', font: 'main', size: 10, width: 20, wrap: 'cjk' }], ...more,
  }, { 'text.csv': 'keys,ja\na,サバーク\n' });
  assert.equal(cli([japanese({})]).code, 1);
  assert.equal(cli([japanese({ allowLineStart: 'ー' })]).code, 0);
});

test('samples and markup are applied before measuring, and gaps are reported', () => {
  const settings = (more) => project({ boxes: [{ key: 'a', font: 'main', size: 16, width: 100, wrap: 'none' }], ...more }, { 'text.csv': 'keys,en\na,<b>Hi</b> {name}\n' });
  assert.match(cli([settings({ markup: 'html', samples: { '{name}': 'Al' } })]).out, /1 text checked, 0 with/);
  assert.match(cli([settings({ markup: 'html', samples: { '{name}': 'Alexandria' } })]).out, /208 wide in a box 100/);
  assert.match(cli([settings({ markup: 'html' })]).out, /no value for them: \{name\}/);
  const bbcode = project({ markup: 'bbcode', boxes: [{ key: 'a', font: 'main', size: 16, width: 100 }] }, { 'text.csv': 'keys,en\na,[wave amp=5]Hi[/wave][img]res://long/path.png[/img] [E]\n' });
  assert.match(cli([bbcode]).out, /1 text checked, 0 with/);
});

test('keys without a box are counted, never passed silently', () => {
  assert.match(cli([project({ boxes: [{ key: 'menu.quit', font: 'main', size: 16 }] })]).out, /1 key belongs to no box and was not checked: menu\.new/);
});

test('wrong settings give one clear line and exit code 2', () => {
  const cases = [
    [{ box: 1 }, /unknown setting "box"/], [{ translations: 'nope.csv' }, /no translation file matches nope\.csv/],
    [{ boxes: [{ key: 'a', font: 'other', size: 1 }] }, /no font called "other"/], [{ boxes: [{ key: 'a', font: 'main' }] }, /"size", the font size, is missing/],
    [{ boxes: [{ key: 'a', font: 'main', size: 5, wrap: 'words' }] }, /"wrap" must be one of/], [{ boxes: [{ key: 'zzz', font: 'main', size: 5 }] }, /no text belongs to any box/],
    [{ fonts: { main: 'gone.ttf' } }, /cannot read the font .*gone\.ttf/], [{ fonts: { main: 'text.csv' } }, /is not a TTF, OTF or TTC font/],
    [{ fonts: { main: { file: join(root, FONTS.latin), axes: { wght: 700 } } } }, /has no "wght" axis/], [{ fonts: { main: { ja: 'x.ttf' } } }, /no entry for en, and no "\*"/],
  ];
  for (const [settings, message] of cases) {
    const { code, err } = cli([project(settings)]);
    assert.equal(code, 2, String(message));
    assert.match(err, message);
  }
  assert.equal(cli(['missing.json']).code, 2);
  assert.equal(cli([project(), '--wrong']).code, 2);
  assert.equal(cli([project(), '--lang', 'ja']).code, 2);
});

test('the report draws every problem, stores each outline once and escapes text', () => {
  const file = project({}, { 'text.csv': 'keys,en,fr\nmenu.<b>,<script>alert(1)</script>,MMMMMMMMMMMMMMMM\nmenu.ok,Hi,Hi\n' });
  const report = join(folder({}), 'deep/report.html');
  assert.equal(cli([file, '--report', report]).code, 1);
  const page = readFileSync(report, 'utf8');
  assert.match(page, /2 of 4 texts have problems/);
  assert.equal(page.match(/<article/g).length, 2);
  assert.ok(!page.includes('<script>alert'));
  const [use] = page.match(/<use href="#(g\d+)"[^>]*>(?:<use href="#\1"[^>]*>){15}/);
  assert.ok(use, 'sixteen Ms share one outline');
  const ids = [...page.matchAll(/<path id="(g\d+)"/g)].map((match) => match[1]);
  assert.equal(new Set(ids).size, ids.length);
  assert.match(page, /<rect class="spill" x="120" y="0" width="136" height="16"\/>/);
  assert.equal(cli([file, '--report', report, '--all']).code, 1);
  assert.equal(readFileSync(report, 'utf8').match(/<article/g).length, 4);
});

test('on GitHub: notes on the lines, a table on the run page, nothing broken by odd text', () => {
  const file = project({}, { 'text.csv': 'keys,en\n"menu.a,b:100%|x",Nouvelle partie\n' });
  const summary = join(folder({ 'summary.md': '' }), 'summary.md');
  const { out } = cli([file], { GITHUB_ACTIONS: 'true', GITHUB_STEP_SUMMARY: summary });
  assert.match(out, /::error file=.*text\.csv,line=2,title=menu\.a%2Cb%3A100%25\|x \(en\)::overflow: 240 wide/);
  assert.match(readFileSync(summary, 'utf8'), /\| menu\.a,b:100%&#124;x \| en \| Button \| overflow \|/);
  assert.match(cli([file, '--fail-on', 'none'], { GITHUB_ACTIONS: 'true' }).out, /::warning /);
});

test('the steps of action.yml run as written', { skip: process.platform === 'win32' && 'needs bash' }, () => {
  const action = readFileSync(join(root, 'action.yml'), 'utf8');
  const script = action.match(/run: (node .*)/)[1];
  const declared = [...action.split('outputs:')[0].matchAll(/^  ([a-z-]+):$/gm)].map((match) => match[1]);
  for (const [, name] of action.matchAll(/inputs\.([a-z-]+)/g)) assert.ok(declared.includes(name), name);
  const cwd = folder({});
  const env = { PATH: process.env.PATH, GITHUB_ACTION_PATH: root, CONFIG: join(root, 'example/tofuspill.json'), REPORT: 'my report.html', FAIL_ON: 'overflow' };
  const go = (langs) => spawnSync('bash', ['-e', '-o', 'pipefail', '-c', script], { cwd, env: { ...env, LANGS: langs }, encoding: 'utf8' });
  assert.equal(go('').status, 1);
  assert.equal(go('en,ja').status, 0);
  assert.ok(existsSync(join(cwd, 'my report.html')));
});

test('the command runs from its file', () => {
  assert.match(execFileSync(process.execPath, [join(root, 'bin/tofuspill.js'), '--help'], { encoding: 'utf8' }), /tofuspill \[settings\.json\]/);
});
