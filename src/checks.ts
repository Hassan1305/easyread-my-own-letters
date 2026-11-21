// Safety checks. Pure functions, no AI. Every date and money amount the app
// shows must appear word for word in the original letter text.

const MONTHS =
  'jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?';

const DATE_PATTERNS: RegExp[] = [
  // 14 December 2026, 14th Dec 2026, 14 December
  new RegExp(`\\b\\d{1,2}(?:st|nd|rd|th)?\\s+(?:${MONTHS})\\.?(?:\\s+\\d{4})?\\b`, 'gi'),
  // December 14, 2026 / December 14
  new RegExp(`\\b(?:${MONTHS})\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?(?:,?\\s+\\d{4})?\\b`, 'gi'),
  // 05-FEB-2025, 5-Feb-25
  new RegExp(`\\b\\d{1,2}-(?:${MONTHS})-\\d{2,4}\\b`, 'gi'),
  // 14/12/2026, 14-12-26, 14.12.2026
  /\b\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}\b/g,
];

// £1,250.00  £45  $12.50  €9  45.00 GBP
const MONEY_PATTERN = /(?:[£$€] ?\d[\d,]*(?:\.\d{1,2})?)|(?:\b\d[\d,]*(?:\.\d{1,2})? ?(?:GBP|USD|EUR|pounds?|pence|p)\b)/gi;

export function normalize(s: string): string {
  return s.toLowerCase().replace(/\s+/g, ' ').trim();
}

function uniq(items: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of items) {
    const key = normalize(item);
    if (!seen.has(key)) {
      seen.add(key);
      out.push(item.trim());
    }
  }
  return out;
}

export function findDates(text: string): string[] {
  const found: string[] = [];
  for (const re of DATE_PATTERNS) {
    for (const m of text.matchAll(re)) found.push(m[0]);
  }
  // Drop a match that sits inside a longer match ("14 December" inside "14 December 2026").
  const all = uniq(found);
  return all.filter((d) => !all.some((o) => o !== d && normalize(o).includes(normalize(d))));
}

export function findMoney(text: string): string[] {
  return uniq([...text.matchAll(MONEY_PATTERN)].map((m) => m[0]));
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * True when `value` appears word for word (ignoring case and spacing) in the source,
 * as a whole value: "4 December" does not match inside "14 December",
 * and "£1,250" does not match inside "£1,250.00".
 */
export function appearsIn(source: string, value: string): boolean {
  const v = normalize(value).replace(/[.,]+$/, '');
  if (!v) return true;
  const re = new RegExp(`(?<![\\w£$€.,])${escapeRegExp(v)}(?![\\w]|[.,]\\d)`);
  return re.test(normalize(source));
}

export interface ValueCheck {
  value: string;
  kind: 'date' | 'money' | 'phone';
  ok: boolean;
}

// UK phone numbers: 0800 000 0002, (01234) 567890, 0100 000 0001, 077 7777 777.
const PHONE_PATTERN = /(?<![\d])(?:\(0\d{2,4}\)|0\d{2,4})[\s-]?\d{3,4}[\s-]?\d{3,4}(?![\d])/g;

export function findPhones(text: string): string[] {
  return uniq([...text.matchAll(PHONE_PATTERN)].map((m) => m[0]));
}

/** A phone number is fine when the same digits, in order, are in the letter. A wrong digit means a wrong call. */
export function phoneAppearsIn(source: string, value: string): boolean {
  const digits = value.replace(/\D/g, '');
  return findPhones(source).some((p) => p.replace(/\D/g, '') === digits);
}

/** Every date and money amount inside `shown` must also be in `source`. */
/**
 * Money is fine when the same digits are in the letter, with or without the currency sign:
 * many bills print "1051.14" in a "£" column. The digits must still match exactly.
 */
export function moneyAppearsIn(source: string, value: string): boolean {
  if (appearsIn(source, value)) return true;
  const digits = value.replace(/[£$€]|\s*(GBP|USD|EUR|pounds?|pence|p)\b/gi, '').trim();
  return /\d/.test(digits) && appearsIn(source, digits);
}

export function checkValues(source: string, shown: string): ValueCheck[] {
  return [
    ...findDates(shown).map((value) => ({ value, kind: 'date' as const, ok: appearsIn(source, value) })),
    ...findMoney(shown).map((value) => ({ value, kind: 'money' as const, ok: moneyAppearsIn(source, value) })),
    ...findPhones(shown).map((value) => ({ value, kind: 'phone' as const, ok: phoneAppearsIn(source, value) })),
  ];
}

const MONTH_INDEX = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** "14 December 2026", "December 14, 2026", "14/12/2026" -> "2026-12-14" (UK day-first). */
export function dateKey(s: string): string | null {
  const t = s.toLowerCase();
  const month = MONTH_INDEX.findIndex((m) => new RegExp(`\\b${m}`).test(t));
  const year = t.match(/\b(\d{4})\b/)?.[1] ?? '';
  if (month >= 0) {
    const day = t.replace(/\b\d{4}\b/, '').match(/\b(\d{1,2})(?:st|nd|rd|th)?\b/)?.[1];
    if (!day) return null;
    return `${year}-${month + 1}-${Number(day)}`;
  }
  const m = t.match(/\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})\b/);
  if (!m) return null;
  const y = m[3].length === 2 ? `20${m[3]}` : m[3];
  return `${y}-${Number(m[2])}-${Number(m[1])}`;
}

/** "£1,250.00" -> "£1250", "£1250" -> "£1250", "45 pounds" -> "£45". */
export function moneyKey(s: string): string | null {
  const t = s.toLowerCase();
  const cur = t.includes('$') || t.includes('usd') ? '$' : t.includes('€') || t.includes('eur') ? '€' : '£';
  const n = t.match(/\d[\d,]*(?:\.\d{1,2})?/)?.[0];
  if (!n) return null;
  return `${cur}${Number(n.replace(/,/g, ''))}`;
}

export interface Fix {
  from: string;
  to: string;
}

/**
 * The model often re-formats a value ("£1250.00" for "£1,250.00", "December 14, 2026"
 * for "14 December 2026"). When a shown value means exactly the same as one value in the
 * letter, swap in the letter's own wording so the user sees what the letter says.
 * Values with no exact equivalent in the letter are left alone, so the check still flags them.
 */
export function restoreValues(source: string, shown: string): { text: string; fixes: Fix[] } {
  const fixes: Fix[] = [];
  let text = shown;
  const srcDates = findDates(source);
  const srcMoney = findMoney(source);
  const swap = (value: string, candidates: string[], key: (s: string) => string | null) => {
    if (appearsIn(source, value)) return;
    const k = key(value);
    if (!k) return;
    const matches = candidates.filter((c) => key(c) === k);
    // Only swap when the letter has one clear wording, or all its wordings agree.
    if (matches.length >= 1) {
      text = text.split(value).join(matches[0]);
      fixes.push({ from: value, to: matches[0] });
    }
  };
  findDates(shown).forEach((d) => swap(d, srcDates, dateKey));
  findMoney(shown).forEach((m) => swap(m, srcMoney, moneyKey));
  return { text, fixes };
}

/**
 * Compare the dates and money in the transcription with a second, separate read of the photo.
 * Returns the transcription values that the second read does not agree with. These must not
 * be trusted: show "Check this with someone" wherever they appear.
 */
export function disputedValues(transcript: string, second: { dates: string[]; amounts: string[] }): string[] {
  const dateKeys = new Set(second.dates.map(dateKey).filter(Boolean));
  const moneyKeys = new Set(second.amounts.map(moneyKey).filter(Boolean));
  return [
    ...findDates(transcript).filter((d) => !dateKeys.has(dateKey(d))),
    ...findAmounts(transcript).filter((m) => !moneyKeys.has(moneyKey(m))),
  ];
}

// Bare amounts with pence, as bills print them in a "£" column: 1051.14, 1,250.00.
// Not part of a date (14.12.2026) or a longer number.
const BARE_AMOUNT = /(?<![\d.,/-])\d{1,3}(?:,\d{3})*\.\d{2}(?![\d.,/-]?\d)/g;

/** Money with a sign or unit, plus bare amounts with pence. Used to cross-check photo reads. */
export function findAmounts(text: string): string[] {
  const out = findMoney(text);
  const keys = new Set(out.map(moneyKey));
  for (const m of text.matchAll(BARE_AMOUNT)) {
    if (!keys.has(moneyKey(m[0]))) {
      keys.add(moneyKey(m[0]));
      out.push(m[0]);
    }
  }
  return out;
}

/** Dates and amounts in the letter that the Easy Read output never mentions. */
export function findMissed(source: string, output: string): string[] {
  const values = [...findDates(source), ...findMoney(source)];
  return values.filter((v) => !appearsIn(output, v));
}

// Easy Read style rules (Scottish Government + NHS England guidance).
export const MAX_WORDS = 12;
// A colon inside a time (8:40am) is fine.
const BANNED_PUNCTUATION = /(?<!\d):|:(?!\d)|[;()[\]{}]|\s[-–—]\s|[–—]/;
export const BANNED_PHRASES = [
  'you do not need to do anything',
  "you don't need to do anything",
  'no action is needed',
  'no action needed',
  'nothing to worry about',
  "don't worry",
  'do not worry',
];

export interface LintIssue {
  rule: 'too-long' | 'two-ideas' | 'punctuation' | 'banned-phrase' | 'all-caps';
  detail: string;
}

export function lintLine(line: string): LintIssue[] {
  const issues: LintIssue[] = [];
  const words = line.trim().split(/\s+/).filter(Boolean);
  if (words.length > MAX_WORDS) {
    issues.push({ rule: 'too-long', detail: `${words.length} words. Max is ${MAX_WORDS}.` });
  }
  // One idea per line: more than one sentence is two ideas. Ignore dots inside numbers and web addresses.
  if (line.trim().split(/(?<=[.!?])\s+(?=[A-Z])/).length > 1) {
    issues.push({ rule: 'two-ideas', detail: 'Has more than one sentence.' });
  }
  if (BANNED_PUNCTUATION.test(line)) {
    issues.push({ rule: 'punctuation', detail: 'Has a colon, semicolon, dash or bracket.' });
  }
  const lower = normalize(line);
  for (const phrase of BANNED_PHRASES) {
    if (lower.includes(phrase)) issues.push({ rule: 'banned-phrase', detail: `Says "${phrase}".` });
  }
  if (words.some((w) => w.length > 3 && /^[A-Z]+$/.test(w.replace(/[^A-Za-z]/g, '')) && /[A-Z]{4,}/.test(w))) {
    issues.push({ rule: 'all-caps', detail: 'Has a word in capital letters.' });
  }
  return issues;
}
