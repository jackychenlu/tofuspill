// Where a line may break, and what may not stand at either end of one.
import { LineBreaker } from 'linebreak';
import { splitGraphemes } from './font.js';

// Closing marks that must follow the text before them (JIS X 4051 and the W3C notes for Chinese and Japanese).
const CLOSING = '、。，．,.：；:;！？!?‼⁇⁈⁉’”）)」』】]〕〉》〗〙〛｝}〟｠»›';
// These also stay off the start of a wrapped line, though a line typed that way on purpose is fine.
const CONTINUING = '…‥・·‧ー〜～゠‐–％%‰℃°々〻ヽヾゝゞ／ๆฯ' + 'ぁぃぅぇぉっゃゅょゎゕゖァィゥェォッャュョヮヵヶㇰㇱㇲㇳㇴㇵㇶㇷㇸㇹㇺㇻㇼㇽㇾㇿ';
const OPENING = '‘“（(「『【[〔〈《〖〘〚｛{〝｟«‹¿¡＄￥￡$¥£€';
const PAIRS = '—―…‥⋯';

const DICTIONARY = /[\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]+/gu;
const SMALL_KANA = /[ぁぃぅぇぉっゃゅょゎゕゖァィゥェォッャュョヮヵヶーㇰ-ㇿ\uFF67-\uFF70]/g;
const CJK = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\u3000-\u303F\uFF00-\uFFEF—―…‥⋯‘’“”·・]/u;
const WORD = /[\p{L}\p{N}\p{M}]/u;

export const WRAPS = ['unicode', 'cjk', 'spaces', 'any', 'none'];

/** Positions in the text where the Unicode line breaking rules (UAX #14) allow a new line. */
function unicodeBreaks(text, lang, looseKana = false) {
  const found = new Set();
  const breaker = new LineBreaker(looseKana ? text.replace(SMALL_KANA, '\u3042') : text);
  for (let next = breaker.nextBreak(); next; next = breaker.nextBreak()) found.add(next.position);
  // Thai, Lao, Khmer and Burmese are written without spaces, so their words come from a dictionary.
  for (const run of text.matchAll(DICTIONARY)) {
    for (const word of new Intl.Segmenter(lang, { granularity: 'word' }).segment(run[0])) {
      if (word.index && !CONTINUING.includes(word.segment[0])) found.add(run.index + word.index);
    }
  }
  return found;
}

/** Break positions for one paragraph: those the engine would use, and those the Unicode rules allow. */
export function findBreaks(text, { wrap, engine }, lang) {
  const allowed = unicodeBreaks(text, lang);
  const parts = splitGraphemes(text);
  let used = new Set();
  // Godot lets small kana and the long vowel mark start a line in Japanese.
  if (wrap === 'unicode') used = engine === 'godot' && /^ja\b/.test(lang) ? unicodeBreaks(text, lang, true) : allowed;
  else if (wrap !== 'none') {
    for (let i = 1; i < parts.length; i++) {
      const before = parts[i - 1].text, after = parts[i].text;
      const space = /^[\p{Zs}\t]/u.test(before) && !/^[\u00A0\u202F\u3000]/.test(before) && !/^[\p{Zs}\t]/u.test(after);
      if (space || wrap === 'any' || (wrap === 'cjk' && after.trim() && (CJK.test(before) || CJK.test(after)))) used.add(parts[i].start);
    }
  }
  used.add(text.length);
  return { used: [...used].sort((a, b) => a - b), allowed };
}

/**
 * What is wrong with ending a line with `before` and starting the next with `after`, if anything.
 * `typed` marks a line break that is in the translation itself.
 */
export function badBreak(before, after, { typed = false, allowed = true, permit = '' } = {}) {
  before = before.trimEnd();
  after = after.trimStart();
  if (!before || !after) return undefined;
  const last = splitGraphemes(before).at(-1).text;
  const first = splitGraphemes(after)[0].text;
  if (permit.includes(first)) return undefined;
  if (first === last && PAIRS.includes(first) && !typed) return { rule: 'split-pair', text: first + first };
  // ".5" and ":)" are not closing marks, so an ASCII mark counts only when it stands alone.
  const mark = /[.,:;]/.test(first) && /^.[\p{L}\p{N}()]/u.test(after) ? false : CLOSING.includes(first);
  if (mark && !(typed && /^(\.{2,}|[!?]{2,})/.test(after))) return { rule: 'line-start', text: first };
  if (!typed && CONTINUING.includes(first)) return { rule: 'line-start', text: first };
  if (OPENING.includes(last) && !/^["“]?[$¥£€＄￥￡]$/.test(typed ? last : '')) return { rule: 'line-end', text: last };
  if (!typed && !allowed) {
    const tail = before.match(/[\p{L}\p{N}\p{M}]*$/u)[0], head = after.match(/^[\p{L}\p{N}\p{M}]*/u)[0];
    const word = WORD.test(last) && WORD.test(first);
    return { rule: word ? 'split-word' : 'not-allowed', text: word ? `${tail}|${head}` : `${last}|${first}` };
  }
  return undefined;
}
