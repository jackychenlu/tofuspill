// Reads the settings file and turns it into texts, fonts and boxes.
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { dirname, isAbsolute, join, parse, relative, resolve, sep } from 'node:path';
import { SetupError } from './errors.js';
import { langCode, readTranslations } from './read.js';
import { WRAPS } from './rules.js';

const TOP = ['translations', 'fonts', 'boxes', 'defaults', 'samples', 'markup', 'allowLineStart', 'ignore', 'source', '$schema'];
const BOX = ['key', 'match', 'name', 'font', 'size', 'width', 'height', 'lines', 'wrap', 'breakWords', 'engine', 'lineHeight', 'lineGap', 'direction', 'markup', 'langs'];
export const CHECKS = ['missing-glyph', 'overflow', 'bad-break'];

function readJsonFile(file) {
  let text;
  try { text = readFileSync(file, 'utf8'); } catch { throw new SetupError(`cannot read ${file}`); }
  try { return JSON.parse(text); } catch (error) { throw new SetupError(`${file}: ${error.message}`); }
}

function onlyKnown(object, known, where) {
  for (const name of Object.keys(object)) {
    if (!known.includes(name)) throw new SetupError(`${where}: unknown setting "${name}". Known: ${known.join(', ')}`);
  }
}

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const glob = (pattern) => new RegExp(`^${pattern.split('*').map(escape).join('.*')}$`, 's');

/** Files matching a path in which `*` is any part of one name and `{lang}` is a language code. */
function findFiles(root, pattern) {
  // On Windows an absolute path starts with a drive, such as C:\.
  const top = isAbsolute(pattern) ? parse(pattern).root : '';
  let found = [{ path: top || root }];
  for (const part of pattern.slice(top.length).split(sep === '\\' ? /[\\/]/ : '/').filter(Boolean)) {
    if (!/[*]|\{lang\}/.test(part)) {
      found = found.map((item) => ({ ...item, path: join(item.path, part) }));
      continue;
    }
    const test = new RegExp(`^${part.split(/(\*|\{lang\})/).map((piece) => piece === '*' ? '[^/]*' : piece === '{lang}' ? '(?<lang>[A-Za-z0-9_-]+)' : escape(piece)).join('')}$`);
    found = found.flatMap((item) => (existsSync(item.path) ? readdirSync(item.path).sort() : []).flatMap((name) => {
      const match = name.match(test);
      if (!match) return [];
      const lang = match.groups?.lang ? langCode(match.groups.lang) : item.lang;
      return match.groups?.lang && !lang ? [] : [{ path: join(item.path, name), lang }];
    }));
  }
  return found.filter((item) => existsSync(item.path));
}

/** Picks the entry for a language: "zh-TW", then "zh", then "*". */
export function forLang(table, lang) {
  for (let code = lang; code; code = code.includes('-') ? code.slice(0, code.lastIndexOf('-')) : '') {
    const name = Object.keys(table).find((key) => key.replaceAll('_', '-').toLowerCase() === code.toLowerCase());
    if (name) return table[name];
  }
  return table['*'];
}

const number = (box, name, where, min = 0) => {
  const value = box[name];
  if (value !== undefined && !(typeof value === 'number' && value > min)) throw new SetupError(`${where}: "${name}" must be a number above ${min}`);
};

function checkBox(box, where) {
  onlyKnown(box, BOX, where);
  for (const name of ['size', 'width', 'height', 'lines', 'lineHeight']) number(box, name, where);
  number(box, 'lineGap', where, -Infinity);
  if (box.wrap !== undefined && !WRAPS.includes(box.wrap)) throw new SetupError(`${where}: "wrap" must be one of ${WRAPS.join(', ')}`);
  if (box.engine !== undefined && box.engine !== 'godot') throw new SetupError(`${where}: "engine" can only be "godot"`);
  if (box.direction !== undefined && !['auto', 'ltr', 'rtl'].includes(box.direction)) throw new SetupError(`${where}: "direction" must be auto, ltr or rtl`);
  if (box.markup !== undefined && !['none', 'html', 'bbcode'].includes(box.markup)) throw new SetupError(`${where}: "markup" must be none, html or bbcode`);
  for (const [lang, more] of Object.entries(box.langs ?? {})) checkBox(more, `${where}, ${lang}`);
}

/** Settings for a check of the characters alone, made from what stands on the command line. */
export function quickConfig({ files, fonts, atlases = [] }) {
  if (atlases.length > fonts.length) throw new SetupError('--atlas: there are more of them than fonts');
  const entries = files.flatMap((name) => {
    const found = /[*]|\{lang\}/.test(name) ? findFiles(process.cwd(), name) : [{ path: resolve(name) }];
    if (!found.length) throw new SetupError(`no translation file matches ${name}`);
    return found.flatMap(({ path, lang }) => {
      if (!existsSync(path)) throw new SetupError(`cannot read ${name}`);
      return readTranslations(path, { lang }, relative(process.cwd(), path) || path);
    });
  });
  if (!entries.length) throw new SetupError('there are no texts in these files');
  const list = fonts.map((file, i) => ({ file: resolve(file), ...(atlases[i] && { atlas: resolve(atlases[i]) }) }));
  const box = { name: 'any box', size: 16, wrap: 'none' };
  return { entries, boxes: [{ ...box, holds: () => true, fontsFor: () => list, forLang: () => box }] };
}

export function loadConfig(file) {
  const path = resolve(file), root = dirname(path);
  const config = readJsonFile(path);
  onlyKnown(config, TOP, file);
  const show = (target) => relative(process.cwd(), target) || target;

  const entries = [].concat(config.translations ?? []).flatMap((item) => {
    const { file: pattern, ...options } = typeof item === 'string' ? { file: item } : item;
    if (!pattern) throw new SetupError(`${file}: every translation needs a "file"`);
    const files = findFiles(root, pattern);
    if (!files.length) throw new SetupError(`${file}: no translation file matches ${pattern}`);
    return files.flatMap(({ path: found, lang }) => readTranslations(found, { ...options, lang: options.lang ?? lang }, show(found)));
  });
  if (!entries.length) throw new SetupError(`${file}: "translations" gives no texts`);

  const fontFile = (item, base) => {
    const { file: name, ...rest } = typeof item === 'string' ? { file: item } : item;
    return { ...rest, file: resolve(base, name), ...(rest.atlas && { atlas: resolve(base, rest.atlas) }) };
  };
  const fonts = {};
  for (const [name, value] of Object.entries(config.fonts ?? {})) {
    const table = typeof value === 'string' || Array.isArray(value) || value.file ? { '*': value } : value;
    fonts[name] = Object.fromEntries(Object.entries(table).map(([lang, list]) => [lang, [].concat(list).map((item) => fontFile(item, root))]));
  }

  const defaults = config.defaults ?? {};
  checkBox(defaults, `${file}, defaults`);
  const boxes = [].concat(config.boxes ?? []).flatMap((item) => {
    if (typeof item !== 'string') return [{ box: item, base: root, from: file }];
    const target = resolve(root, item);
    const list = readJsonFile(target);
    if (!Array.isArray(list)) throw new SetupError(`${item}: expected a list of boxes`);
    return list.map((box) => ({ box, base: dirname(target), from: item }));
  }).map(({ box: own, base, from }, index) => {
    const box = { ...defaults, ...Object.fromEntries(Object.entries(own).filter(([, value]) => value !== null)) };
    const where = `${from}, box ${own.name ?? own.key ?? own.match ?? index + 1}`;
    checkBox(box, where);
    if (box.key === undefined && box.match === undefined) throw new SetupError(`${where}: say which texts go in it with "key" or "match"`);
    if (box.size === undefined) throw new SetupError(`${where}: "size", the font size, is missing`);
    if (box.font === undefined) throw new SetupError(`${where}: "font" is missing`);
    if (typeof box.font === 'string' && !fonts[box.font]) throw new SetupError(`${where}: there is no font called "${box.font}"`);
    const table = typeof box.font === 'string' ? fonts[box.font] : { '*': [].concat(box.font).map((item) => fontFile(item, base)) };
    const patterns = [].concat(box.match ?? []).map(glob);
    return {
      ...box,
      name: box.name ?? String(box.key ?? [].concat(box.match).join(', ')),
      holds: (key) => [].concat(box.key ?? []).includes(key) || patterns.some((pattern) => pattern.test(key)),
      fontsFor: (lang) => {
        const list = forLang(table, lang);
        if (!list) throw new SetupError(`${where}: its font has no entry for ${lang}, and no "*"`);
        return list;
      },
      forLang: (lang) => ({ ...box, ...(forLang(box.langs ?? {}, lang) ?? {}) }),
    };
  });
  if (!boxes.length) throw new SetupError(`${file}: there are no "boxes"`);

  const ignore = [].concat(config.ignore ?? []).map((rule) => {
    onlyKnown(rule, ['key', 'lang', 'check', 'why'], `${file}, ignore`);
    if (rule.check && !CHECKS.includes(rule.check)) throw new SetupError(`${file}, ignore: "check" must be one of ${CHECKS.join(', ')}`);
    return (problem) => (!rule.key || glob(rule.key).test(problem.key)) && (!rule.lang || glob(rule.lang).test(problem.lang)) && (!rule.check || rule.check === problem.check);
  });
  return { entries, boxes, ignore, samples: config.samples ?? {}, markup: config.markup ?? 'none', permit: config.allowLineStart ?? '', source: config.source };
}
