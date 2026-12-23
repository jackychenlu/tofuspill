// Reads translations from CSV, JSON and PO into { key, lang, text, file, line }.
import { readFileSync } from 'node:fs';
import { basename, dirname, extname } from 'node:path';
import { SetupError } from './errors.js';

const names = new Intl.DisplayNames(['en'], { type: 'language', fallback: 'none' });

/** 'zh_TW' -> 'zh-TW', or undefined when it is not a language code. */
export function langCode(raw) {
  const code = raw.trim().replaceAll('_', '-');
  if (!/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(code)) return undefined;
  try {
    return names.of(code) ? code : undefined;
  } catch {
    return undefined;
  }
}

export function readTranslations(file, options = {}, shownAs = file) {
  const text = readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
  const type = (options.format ?? extname(file).slice(1)).toLowerCase();
  const entries =
    type === 'csv' || type === 'tsv' ? readCsv(text, options, shownAs)
    : type === 'json' ? readJson(text, options, shownAs)
    : type === 'po' ? readPo(text, options, shownAs)
    : undefined;
  if (!entries) throw new SetupError(`${shownAs}: only CSV, TSV, JSON and PO files can be read`);
  return entries.map((entry) => ({ ...entry, file: shownAs }));
}

function langFromPath(file) {
  return langCode(basename(file, extname(file))) ?? langCode(basename(dirname(file))) ??
    langCode(basename(file, extname(file)).split('.').at(-1));
}

export function parseCsv(text) {
  const header = text.slice(0, text.search(/\r|\n|$/));
  const delimiter = [',', ';', '\t'].map((d) => [header.split(d).length, d]).sort((a, b) => b[0] - a[0])[0][1];
  const rows = [];
  let row = [], cell = '', quoted = false, line = 1, start = 1;
  const endCell = () => { row.push(cell); cell = ''; };
  const endRow = () => {
    endCell();
    if (row.length > 1 || row[0] !== '') rows.push({ cells: row, line: start });
    row = [];
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '\n') line++;
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (c === '"' && cell === '') quoted = true;
    else if (c === delimiter) endCell();
    else if (c === '\n') { endRow(); start = line; }
    else if (c !== '\r' || text[i + 1] !== '\n') cell += c;
  }
  if (quoted) throw new SetupError(`a quote opened on line ${start} is never closed`);
  if (cell !== '' || row.length) endRow();
  return rows;
}

function readCsv(text, options, file) {
  let rows;
  try { rows = parseCsv(text); } catch (error) { throw new SetupError(`${file}: ${error.message}`); }
  if (!rows.length) return [];
  const header = rows[0].cells.map((cell) => cell.trim());
  const keyColumn = options.keyColumn ? header.indexOf(options.keyColumn) : 0;
  if (keyColumn < 0) throw new SetupError(`${file}: there is no column "${options.keyColumn}"`);
  const columns = [];
  header.forEach((name, index) => {
    if (index === keyColumn) return;
    // Godot writes "zh_TW", Unity writes "Chinese (Traditional)(zh-TW)".
    const lang = options.columns ? options.columns[name] : langCode(name) ?? langCode(name.match(/\(([^()]+)\)$/)?.[1] ?? '');
    if (lang) columns.push({ index, lang });
  });
  if (!columns.length) {
    throw new SetupError(`${file}: no column is named after a language (found: ${header.join(', ')}). Name them with "columns"`);
  }
  const entries = [];
  for (const { cells, line } of rows.slice(1)) {
    const key = cells[keyColumn]?.trim();
    if (!key) continue;
    for (const { index, lang } of columns) {
      const value = cells[index] ?? '';
      if (value.trim()) entries.push({ key, lang, text: options.escapes === false ? value : unescape(value), line });
    }
  }
  return entries;
}

function unescape(text) {
  return text.replace(/\\(n|r|t|"|\\)/g, (_, c) => ({ n: '\n', r: '\r', t: '\t' })[c] ?? c);
}

function readJson(text, options, file) {
  let data;
  try { data = JSON.parse(text); } catch (error) { throw new SetupError(`${file}: ${error.message}`); }
  if (data === null || typeof data !== 'object') throw new SetupError(`${file}: expected an object of texts`);
  const entries = [];
  const walk = (value, path, lang) => {
    if (typeof value === 'string') {
      if (value.trim()) entries.push({ key: path.join('.'), lang, text: value });
    } else if (value && typeof value === 'object') {
      for (const [name, child] of Object.entries(value)) walk(child, [...path, name], lang);
    }
  };
  const top = Object.keys(data);
  if (!options.lang && top.length && top.every((name) => langCode(name) && typeof data[name] === 'object')) {
    for (const name of top) walk(data[name], [], langCode(name));
    return entries;
  }
  const lang = options.lang ?? langFromPath(file);
  if (!lang) throw new SetupError(`${file}: cannot tell its language. Add "lang"`);
  walk(data, [], lang);
  return entries;
}

function readPo(text, options, file) {
  const entries = [];
  let item = {}, field, headerLang;
  const flush = () => {
    const { msgid, forms = {}, line, fuzzy } = item;
    if (msgid === '') headerLang = forms[0]?.match(/^Language:[ \t]*(\S+)/m)?.[1];
    else if (msgid !== undefined && !fuzzy) {
      for (const value of Object.values(forms)) if (value.trim()) entries.push({ key: msgid, text: value, line });
    }
    item = {};
    field = undefined;
  };
  const quoted = (source, line) => {
    try { return JSON.parse(source.replace(/\\(?!["\\/bfnrtu])/g, '\\\\')); } catch {
      throw new SetupError(`${file}:${line}: cannot read ${source}`);
    }
  };
  text.split(/\r?\n/).forEach((raw, index) => {
    const line = raw.trim();
    if (line.startsWith('#~')) return;
    if (line === '') return flush();
    if (line.startsWith('#')) {
      if (item.msgid !== undefined) flush();
      if (/^#,.*\bfuzzy\b/.test(line)) item.fuzzy = true;
      return;
    }
    const match = line.match(/^(msgctxt|msgid_plural|msgid|msgstr)(?:\[(\d+)\])?\s*(".*")$/);
    if (match) {
      const [, name, form, value] = match;
      if ((name === 'msgctxt' || (name === 'msgid' && item.context === undefined)) && item.msgid !== undefined) flush();
      const body = quoted(value, index + 1);
      if (name === 'msgstr') {
        const slot = form ?? 0;
        item.line ??= index + 1;
        (item.forms ??= {})[slot] = body;
        field = (more) => { item.forms[slot] += more; };
      } else {
        const slot = { msgctxt: 'context', msgid: 'msgid', msgid_plural: 'plural' }[name];
        item[slot] = body;
        field = (more) => { item[slot] += more; };
      }
    } else if (/^".*"$/.test(line) && field) field(quoted(line, index + 1));
    else throw new SetupError(`${file}:${index + 1}: this is not a PO line: ${line.slice(0, 60)}`);
  });
  flush();
  const lang = options.lang ?? (headerLang && langCode(headerLang)) ?? langFromPath(file);
  if (!lang) throw new SetupError(`${file}: cannot tell its language. Add "lang"`);
  return entries.map((entry) => ({ ...entry, lang }));
}
