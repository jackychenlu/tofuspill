import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { parseArgs } from 'node:util';
import { characterFiles } from './characters.js';
import { check } from './check.js';
import { CHECKS, loadConfig, quickConfig } from './config.js';
import { SetupError } from './errors.js';
import { langCode } from './read.js';
import { htmlReport } from './report.js';

const HELP = `tofuspill [settings.json]      default: tofuspill.json
tofuspill --font <font.ttf> <translations...>

Lays out every translation with your fonts and finds missing glyphs,
text that spills out of its box and bad line breaks. With --font it
needs no settings, and looks for missing glyphs only.

  --font <file>          a font to check the translations with. Give more
                         than one to fall back on the next
  --atlas <file>         the TextMesh Pro .asset, BMFont .fnt or .txt that
                         holds the characters your game ships of that font
  --chars <folder>       write the characters that each font needs, ready
                         for a font atlas
  --report <file.html>   write a picture of every text with a problem
  --all                  put the texts without problems in the report too
  --json <file.json>     write the problems as JSON
  --lang <ja,ko>         check only these languages
  --fail-on <checks>     which checks fail the run: ${CHECKS.join(',')}
                         (default: all; "none" always passes)
  --help

Exit code: 0 nothing failed, 1 problems found, 2 wrong settings or files.`;

const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;

function save(file, text) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

export function run(argv, { env = process.env, print = console.log, complain = console.error } = {}) {
  try {
    return main(argv, env, print);
  } catch (error) {
    if (!(error instanceof SetupError) && !/^ERR_PARSE_ARGS/.test(error.code ?? '')) throw error;
    complain(`tofuspill: ${error.message}`);
    return 2;
  }
}

function main(argv, env, print) {
  const { values, positionals } = parseArgs({
    args: argv, allowPositionals: true,
    options: { font: { type: 'string', multiple: true }, atlas: { type: 'string', multiple: true }, chars: { type: 'string' }, report: { type: 'string' }, all: { type: 'boolean' }, json: { type: 'string' }, lang: { type: 'string' }, 'fail-on': { type: 'string' }, help: { type: 'boolean', short: 'h' } },
  });
  if (values.help) { print(HELP); return 0; }
  const quick = values.font !== undefined;
  if (!quick && values.atlas) throw new SetupError('--atlas goes with --font. In a settings file, write "atlas" beside the font\'s "file"');
  if (quick && !positionals.length) throw new SetupError('name the translation files after the font');
  if (!quick && positionals.length > 1) throw new SetupError('give one settings file, or name a font with --font');
  const failOn = values['fail-on'] === undefined ? CHECKS : values['fail-on'] === 'none' ? [] : values['fail-on'].split(',').map((name) => name.trim());
  for (const name of failOn) if (!CHECKS.includes(name)) throw new SetupError(`--fail-on: "${name}" is not one of ${CHECKS.join(', ')}`);

  const config = quick ? quickConfig({ files: positionals, fonts: values.font, atlases: values.atlas }) : loadConfig(positionals[0] ?? 'tofuspill.json');
  if (values.lang) {
    const wanted = values.lang.split(',').map((name) => langCode(name) ?? name);
    const known = new Set(config.entries.map((entry) => entry.lang));
    for (const name of wanted) if (!known.has(name)) throw new SetupError(`--lang: no texts in "${name}". Found: ${[...known].join(', ')}`);
    config.only = wanted;
  }
  const outcome = check(config);
  const { results, unboxed, ignored } = outcome;
  if (!results.length) throw new SetupError('no text belongs to any box. Check "key" and "match"');
  const failed = results.filter((result) => result.problems.length);

  for (const { file, line, key, lang, name, problems } of failed) {
    print(`${file}${line ? `:${line}` : ''}  ${key}  (${quick ? lang : `${lang}, ${name}`})`);
    for (const problem of problems) print(`  ${problem.check}: ${problem.message}`);
  }
  if (failed.length) print('');
  const count = (kind) => failed.filter((result) => result.problems.some((problem) => problem.check === kind)).length;
  print(`${plural(results.length, 'text')} checked, ${failed.length} with problems${quick ? '. Only missing glyphs were looked for' : ` (${CHECKS.map((kind) => `${kind} ${count(kind)}`).join(', ')})`}.`);
  if (ignored) print(`${plural(ignored, 'problem')} ignored by your settings.`);
  if (unboxed.length) print(`${unboxed.length === 1 ? '1 key belongs to no box and was' : `${unboxed.length} keys belong to no box and were`} not checked: ${unboxed.slice(0, 5).join(', ')}${unboxed.length > 5 ? ', ...' : ''}`);
  const unfilled = [...new Set(results.map((result) => result.unfilled).filter(Boolean))];
  if (unfilled.length && !quick) print(`Measured as written, because "samples" has no value for them: ${unfilled.slice(0, 5).join(', ')}${unfilled.length > 5 ? ', ...' : ''}`);

  if (quick || values.chars) {
    // One line for each language, because a translator or a font covers one at a time.
    const missing = new Map();
    for (const { lang, laid } of results) for (const char of laid.missing) missing.set(lang, (missing.get(lang) ?? new Set()).add(char));
    for (const [lang, chars] of missing) print(`Missing in ${lang}: ${[...chars].sort((a, b) => a.codePointAt(0) - b.codePointAt(0)).slice(0, 60).join('')}${chars.size > 60 ? ` and ${chars.size - 60} more` : ''}`);
  }
  if (values.chars) for (const { path, text, count: amount } of characterFiles(results, values.chars)) { save(path, text); print(`Characters: ${path} (${amount})`); }
  if (values.report) { save(values.report, htmlReport(outcome, { all: values.all })); print(`Report: ${values.report}`); }
  if (values.json) {
    save(values.json, `${JSON.stringify({
      checked: results.length, unboxed,
      problems: failed.flatMap(({ file, line, key, lang, name, problems }) => problems.map(({ check: kind, message, fit }) => ({ file, line, key, lang, box: name, check: kind, message, fit }))),
    }, null, 2)}\n`);
  }
  if (env.GITHUB_ACTIONS === 'true') tellGitHub(failed, results.length, failOn, env, print);
  return failed.some((result) => result.problems.some((problem) => failOn.includes(problem.check))) ? 1 : 0;
}

/** Notes beside the changed lines, and a table on the run's page. */
function tellGitHub(failed, total, failOn, env, print) {
  const data = (text) => text.replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A');
  const property = (text) => data(text).replaceAll(':', '%3A').replaceAll(',', '%2C');
  const rows = failed.flatMap((result) => result.problems.map((problem) => ({ ...result, ...problem })));
  // GitHub shows ten notes of each kind for a step.
  for (const kind of ['error', 'warning']) {
    for (const row of rows.filter((item) => failOn.includes(item.check) === (kind === 'error')).slice(0, 10)) {
      print(`::${kind} file=${property(row.file)}${row.line ? `,line=${row.line}` : ''},title=${property(`${row.key} (${row.lang})`)}::${data(`${row.check}: ${row.message}`)}`);
    }
  }
  if (!env.GITHUB_STEP_SUMMARY) return;
  const cell = (text) => String(text).replace(/[\\`*_{}[\]<>|#]/g, (c) => `&#${c.charCodeAt(0)};`).replace(/\s+/g, ' ');
  const table = rows.slice(0, 200).map((row) => `| ${[row.key, row.lang, row.name, row.check, row.message].map(cell).join(' | ')} |`);
  appendFileSync(env.GITHUB_STEP_SUMMARY, [
    `### tofuspill: ${failed.length} of ${total} texts have problems`, '',
    ...(rows.length ? ['| Key | Language | Box | Check | Problem |', '| :-- | :-- | :-- | :-- | :-- |', ...table] : []),
    ...(rows.length > 200 ? ['', `And ${rows.length - 200} more in the report.`] : []), '',
  ].join('\n'));
}
