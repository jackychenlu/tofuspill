// The picture report: one HTML file, with every text drawn from the font's own outlines.
import { CHECKS } from './config.js';

const html = (text) => String(text).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const n = (value) => String(+value.toFixed(2));

const STYLE = `
:root { color-scheme: light dark; --page: #f4f3ef; --card: #fff; --ink: #1d1c1a; --soft: #6b675f; --line: #dcd8ce; --bad: #c22f1b; --box: #2f6f9f; }
@media (prefers-color-scheme: dark) { :root { --page: #171614; --card: #211f1c; --ink: #ece8df; --soft: #a19b8f; --line: #3a372f; --bad: #ff7a62; --box: #7db8e0; } }
* { box-sizing: border-box; }
body { margin: 0; padding: 32px 24px 64px; background: var(--page); color: var(--ink); font: 15px/1.5 system-ui, sans-serif; }
main, header { max-width: 1120px; margin: 0 auto; }
h1 { margin: 0 0 4px; font-size: 24px; }
header p { margin: 0; color: var(--soft); }
nav { display: flex; flex-wrap: wrap; gap: 8px 16px; margin: 20px 0; }
label { display: flex; align-items: center; gap: 8px; }
select { font: inherit; padding: 4px 8px; color: inherit; background: var(--card); border: 1px solid var(--line); border-radius: 6px; }
main { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 340px), 1fr)); gap: 16px; align-items: start; }
article { min-width: 0; padding: 16px; background: var(--card); border: 1px solid var(--line); border-radius: 8px; }
article[hidden] { display: none; }
h2 { margin: 0; font-size: 15px; overflow-wrap: anywhere; }
h2 span { margin-left: 6px; padding: 1px 6px; border: 1px solid var(--line); border-radius: 4px; font-size: 12px; font-weight: 400; }
article > p { margin: 0; color: var(--soft); font-size: 13px; overflow-wrap: anywhere; }
figure { margin: 12px 0; overflow-x: auto; }
svg { display: block; max-width: none; }
ul { margin: 0; padding: 0; list-style: none; }
li { overflow-wrap: anywhere; } li b { color: var(--bad); }
.box { fill: none; stroke: var(--box); stroke-dasharray: 4 3; }
.ink { fill: var(--ink); }
.spill { fill: var(--bad); fill-opacity: .16; }
.tofu { fill: var(--bad); fill-opacity: .12; stroke: var(--bad); }
.mark { stroke: var(--bad); stroke-width: 2; }
`;

const SCRIPT = `
const lang = document.getElementById('lang'), check = document.getElementById('check');
const show = () => { let shown = 0; for (const card of document.querySelectorAll('article')) {
  card.hidden = (lang.value && card.dataset.lang !== lang.value) || (check.value && !card.dataset.checks.split(' ').includes(check.value));
  if (!card.hidden) shown++; }
  document.getElementById('shown').textContent = shown; };
lang.onchange = check.onchange = show;
`;

/** Draws one laid out text as SVG. `glyphs` collects the outlines it uses, so each is stored once. */
export function drawText({ laid, box, key, lang, shown }, glyphs) {
  const boxWidth = box.width ?? laid.width, boxHeight = box.height ?? (box.lines ? Math.max(box.lines, 1) * (laid.lines[0]?.height ?? 0) : laid.height);
  const left = (line) => (line.rtl ? boxWidth - line.width : 0);
  const x0 = Math.min(0, ...laid.lines.map(left)) - 6, x1 = Math.max(boxWidth, ...laid.lines.map((line) => left(line) + line.width)) + 6;
  const y1 = Math.max(boxHeight, laid.height) + 6;
  const body = [];
  const spill = (x, y, width, height) => { if (width > 0.01 && height > 0.01) body.push(`<rect class="spill" x="${n(x)}" y="${n(y)}" width="${n(width)}" height="${n(height)}"/>`); };
  for (const line of laid.lines) {
    const x = left(line), right = x + line.width;
    if (box.width !== undefined) {
      spill(boxWidth, line.y, right - boxWidth, line.height);
      spill(x, line.y, -x, line.height);
    }
  }
  if (box.height !== undefined || box.lines) spill(0, boxHeight, boxWidth, laid.height - boxHeight);
  for (const line of laid.lines) {
    let x = left(line);
    const baseline = line.y + line.baseline;
    for (const run of line.runs) {
      const scale = box.size / run.font.upem;
      for (const glyph of run.glyphs) {
        const gx = x + glyph.x * box.size, gy = baseline - glyph.y * box.size;
        if (glyph.missing) {
          const width = glyph.advance * box.size || box.size / 2;
          body.push(`<rect class="tofu" x="${n(gx + width * 0.08)}" y="${n(baseline - box.size * 0.78)}" width="${n(width * 0.84)}" height="${n(box.size * 0.84)}"/>`);
        } else {
          const path = run.font.path(glyph.id);
          if (!path) continue;
          const name = `${run.font.id}/${glyph.id}`;
          if (!glyphs.has(name)) glyphs.set(name, { id: `g${glyphs.size}`, path });
          body.push(`<use href="#${glyphs.get(name).id}" class="ink" transform="translate(${n(gx)} ${n(gy)}) scale(${+scale.toFixed(6)} ${-scale.toFixed(6)})"/>`);
        }
      }
      x += run.width * box.size;
    }
  }
  for (const { line, rule } of laid.breaks) {
    // Mark the end of the line at fault: the start of the next one, or the end of this one.
    const at = laid.lines[rule === 'line-end' ? line - 1 : line];
    const start = left(at), end = start + at.width;
    const x = (rule === 'line-end') === at.rtl ? start - 2 : end + 2;
    body.push(`<path class="mark" d="M${n(x)} ${n(at.y)}V${n(at.y + at.height)}"/>`);
  }
  body.push(`<rect class="box" x="0" y="0" width="${n(boxWidth)}" height="${n(boxHeight)}"/>`);
  const width = x1 - x0, height = y1 + 6;
  return `<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${html(`${key} (${lang}): ${shown}`)}" width="${n(width)}" height="${n(height)}" viewBox="${n(x0)} -6 ${n(width)} ${n(height)}">${body.join('')}</svg>`;
}

export function defsOf(glyphs) {
  return `<defs>${[...glyphs.values()].map(({ id, path }) => `<path id="${id}" d="${path}"/>`).join('')}</defs>`;
}

export function htmlReport({ results, unboxed = [] }, { all = false, title = 'tofuspill report' } = {}) {
  const failed = results.filter((result) => result.problems.length);
  const drawn = all ? results : failed;
  const glyphs = new Map();
  const cards = drawn.map((result) => {
    const { key, lang, name, file, line, problems, original, box, laid } = result;
    const size = box.width === undefined ? 'no box size' : `${n(box.width)} × ${box.height === undefined ? (box.lines ? `${box.lines} line${box.lines === 1 ? '' : 's'}` : 'any height') : n(box.height)}`;
    const checks = [...new Set(problems.map((problem) => problem.check))].join(' ');
    return `<article data-lang="${html(lang)}" data-checks="${checks}"><h2>${html(key)}<span>${html(lang)}</span></h2>
<p>${html(name)}, ${size}, size ${n(box.size)}, ${laid.lines.length} line${laid.lines.length === 1 ? '' : 's'}</p>
<p>${html(file)}${line ? `:${line}` : ''}</p>
<figure>${drawText(result, glyphs)}</figure>
${original !== undefined && original !== result.text ? `<p>Original: ${html(original)}</p>` : ''}
<ul>${problems.map((problem) => `<li><b>${problem.check}</b> ${html(problem.message)}</li>`).join('') || '<li>No problem</li>'}</ul></article>`;
  });
  const options = (values) => ['<option value="">All</option>', ...values.map((value) => `<option>${html(value)}</option>`)].join('');
  return `<!DOCTYPE html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${html(title)}</title><style>${STYLE}</style>
<header><h1>${failed.length ? `${failed.length} of ${results.length} texts have problems` : `All ${results.length} texts fit`}</h1>
<p>Dashed line: the box. Red area: text outside it. Red square: a character the font lacks. Red bar: a bad line break.</p>
${unboxed.length ? `<p>${unboxed.length === 1 ? '1 key belongs to no box and was' : `${unboxed.length} keys belong to no box and were`} not checked.</p>` : ''}
<nav><label>Language <select id="lang">${options([...new Set(drawn.map((result) => result.lang))].sort())}</select></label>
<label>Check <select id="check">${options(CHECKS)}</select></label><span><span id="shown">${drawn.length}</span> shown</span></nav></header>
<svg width="0" height="0" style="position:absolute" aria-hidden="true">${defsOf(glyphs)}</svg>
<main>${cards.join('\n')}</main>
<script>${SCRIPT}</script></html>
`;
}
