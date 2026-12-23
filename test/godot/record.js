// Records what Godot answers for every case: node test/godot/record.js path/to/godot
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cases } from '../cases.js';

const root = join(import.meta.dirname, '../..');

export function askGodot(godot, exact) {
  const folder = mkdtempSync(join(tmpdir(), 'tofuspill-'));
  const files = [join(folder, 'cases.json'), join(folder, 'answers.json')];
  writeFileSync(files[0], JSON.stringify(cases.map((item) => ({ ...item, exact, fonts: item.fonts.map((font) => join(root, font)) }))));
  execFileSync(godot, ['--headless', '--path', import.meta.dirname, '-s', 'measure.gd', '--', ...files], { stdio: 'inherit' });
  return JSON.parse(readFileSync(files[1], 'utf8'));
}

if (process.argv[1] === import.meta.filename) {
  const godot = process.argv[2];
  const version = execFileSync(godot, ['--version'], { encoding: 'utf8' }).trim();
  const compact = (answers) => answers.map((lines) => lines.map(({ start, end, width, height, missing }) => [start, end, +width.toFixed(3), +height.toFixed(3), missing]));
  const rows = ({ lines }) => `[\n${compact(lines).map((lines) => JSON.stringify(lines)).join(',\n')}\n]`;
  const exact = askGodot(godot, true);
  writeFileSync(join(import.meta.dirname, 'answers.json'),
    `{"version":${JSON.stringify(version)},\n"columns":["start","end","width","height","missing"],\n"exact":${rows(exact)},\n"default":${rows(askGodot(godot, false))},\n"labels":${JSON.stringify(exact.labels)}}\n`);
}
