import { Schema, type GenerativeModel, type Part } from 'firebase/ai';
import { findDates, findMoney } from './checks';
import { letterModel, type Where } from './firebase';

export const CATEGORIES = ['money', 'health', 'home', 'benefits', 'council', 'contact', 'date', 'warning', 'other'] as const;
export type Category = (typeof CATEGORIES)[number];

export interface LetterFacts {
  senderType: string;
  actions: { what: string; by: string; amount: string }[];
  contacts: string[];
  dates: string[];
  amounts: string[];
  unsure: string[];
}

export interface EasyLine {
  text: string;
  category: Category;
  source: string;
}

export interface RunResult {
  sourceText: string;
  facts: LetterFacts;
  lines: EasyLine[];
  inferenceSource: string;
  ms: number;
}

const factsSchema = Schema.object({
  properties: {
    senderType: Schema.enumString({ enum: ['bank', 'health', 'council', 'benefits', 'energy', 'water', 'housing', 'other'] }),
    actions: Schema.array({
      items: Schema.object({ properties: { what: Schema.string(), by: Schema.string(), amount: Schema.string() } }),
    }),
    contacts: Schema.array({ items: Schema.string() }),
    dates: Schema.array({ items: Schema.string() }),
    amounts: Schema.array({ items: Schema.string() }),
    unsure: Schema.array({ items: Schema.string() }),
  },
});

function jsonModel(where: Where, schema: Schema, withImage = false, signal?: AbortSignal): GenerativeModel {
  return letterModel(
    where,
    { promptOptions: { responseConstraint: schema } },
    { generationConfig: { responseMimeType: 'application/json', responseSchema: schema } },
    withImage,
    signal,
  );
}

const TRANSCRIBE_PROMPT = `Copy all the text in this letter exactly as it is written.
Do not change, fix or leave out any words, numbers, dates or money amounts.
Keep the paragraphs. Output only the letter text.`;

const FACTS_PROMPT = `You read a letter for a person with a learning disability.
Find the facts in the letter below. Rules:
- dates: copy every date exactly as written in the letter.
- amounts: copy every money amount exactly as written, with the currency sign. Never round.
- actions: things the reader must do. "by" is the date the action is due or happens on (a deadline or an appointment day),
  copied exactly from the letter, or "" if there is no date.
  "amount" must be a money amount copied exactly from the letter, or "" if none.
- contacts: phone numbers, websites or addresses to contact, copied exactly.
- unsure: anything you could not understand.
Never work out new dates. Never say no action is needed unless the letter says so.

LETTER:
`;

function parseJson<T>(text: string): T {
  const cleaned = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/```$/, '');
  return JSON.parse(cleaned) as T;
}

async function fileToPart(file: File): Promise<Part> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as string);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });
  return { type: 'inlineData', inlineData: { data: dataUrl.split(',')[1], mimeType: file.type } };
}

/** Downloads the on-device model if needed. Must be called from a click. */
export async function prepareDevice(onProgress: (p: number) => void): Promise<void> {
  // Without Chrome's Prompt API the SDK can quietly use the cloud even in ONLY_ON_DEVICE mode.
  // Stop here so the letter never leaves the device unless the person says yes.
  const lm = (globalThis as { LanguageModel?: { availability?: () => Promise<string> } }).LanguageModel;
  if (!lm) throw new Error('This browser does not have the on-device model (Chrome Prompt API).');
  const state = await lm.availability?.().catch(() => 'unavailable');
  if (state === 'unavailable') throw new Error('The on-device model is not available on this device.');
  await letterModel('device', {}, {}, true).initializeDeviceModel(onProgress);
}

/**
 * Reads the photo into text. Streams, so a slow but working read is not cut off:
 * it only stops when the model writes nothing for STALL_MS, and then it aborts the session.
 */
export async function transcribe(file: File, where: Where, onProgress?: (chars: number) => void): Promise<string> {
  if (!['image/jpeg', 'image/png'].includes(file.type)) {
    throw new Error('Please use a JPEG or PNG photo.');
  }
  const ctl = new AbortController();
  try {
    const res = await stallGuard(
      letterModel(where, {}, {}, true, ctl.signal).generateContentStream([TRANSCRIBE_PROMPT, await fileToPart(file)], { signal: ctl.signal }),
      ctl,
    );
    let text = '';
    const it = res.stream[Symbol.asyncIterator]();
    for (let next = await stallGuard(it.next(), ctl); !next.done; next = await stallGuard(it.next(), ctl)) {
      text += next.value.text();
      onProgress?.(text.length);
    }
    return text.trim();
  } finally {
    ctl.abort();
  }
}

/** Waits for one step of a model call. If nothing comes for STALL_MS, aborts the whole call. */
function stallGuard<T>(p: Promise<T>, ctl: AbortController): Promise<T> {
  return withTimeout(p, STALL_MS, 'The reader stopped. Please try again.').catch((e) => {
    ctl.abort();
    throw e;
  });
}

/** One whole (non-streamed) model call with a time limit that aborts the call when it runs out. */
async function withAbort<T>(ms: number, message: string, run: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const ctl = new AbortController();
  try {
    return await withTimeout(run(ctl.signal), ms, message);
  } finally {
    ctl.abort();
  }
}

export interface PhotoValues {
  dates: string[];
  amounts: string[];
}

const valuesSchema = Schema.object({
  properties: {
    dates: Schema.array({ items: Schema.string() }),
    amounts: Schema.array({ items: Schema.string() }),
  },
});

const VALUES_PROMPT = `Look closely at this letter.
List every date and every money amount you can see, copied exactly as printed.
If you are not sure about a digit, still copy what you see.`;

/**
 * A second, separate read of only the dates and money in the photo. Used to cross-check
 * the full transcription, because the transcription is also the "source" for later checks.
 */
export async function readValues(file: File, where: Where): Promise<PhotoValues> {
  const part = await fileToPart(file);
  const res = await withAbort(90_000, 'Checking the numbers took too long.', (signal) =>
    jsonModel(where, valuesSchema, true, signal).generateContent([VALUES_PROMPT, part], { signal }),
  );
  return parseJson<PhotoValues>(res.response.text());
}

const MIN_LINES = 3;

// Streaming uses plain text, one line per row, so lines can be shown as soon as they are written.
const STREAM_PROMPT = `Rewrite this letter in Easy Read English for an adult with a learning disability.
Rules for every line:
- 12 words or fewer. One idea per line. One sentence per line.
- Simple everyday words. Speak to the reader as "you".
- Write numbers as digits. Copy dates and money amounts exactly as they are in the letter.
- Do not use colons, semicolons, dashes or brackets. Use few commas.
- Never say "you do not need to do anything" or "do not worry".
- Put the most important thing first: what the reader must do, and by when.
- Write 12 lines or fewer in total. Only what the reader needs to know or do.
- Keep "if" conditions with the rule they belong to. Never drop the "if" part.
Leave out addresses, reference numbers, bands, percentages, tables of charges
and legal small print unless the reader needs them to act.

Write one line per row. Write nothing else. No headings, no numbers or bullets at the start.

LETTER:
`;

// Picture category by keywords. Plain code, so it is quick, predictable and testable.
const CATEGORY_RULES: [Category, RegExp][] = [
  ['warning', /\b(penalty|fine|court|summons|bailiff|stop|stopped|lose|cut off|disconnect|miss(ed|ing)?|late|fail(ure)?|meter)\b/i],
  ['health', /\b(doctor|gp|nurse|hospital|clinic|test|blood|appointment|medicines?|medications?|surgery|health|eat|drink)\b/i],
  ['benefits', /\b(benefit|benefits|pip|dla|universal credit|allowance|pension|dwp|award(ed)?)\b/i],
  ['contact', /\b(call|phone|ring|telephone|text|email|website|online|contact|visit|write to|www\.)|\d{4} ?\d{3} ?\d{4}/i],
  ['money', /[£$€]|\b(pay|paid|payment|payments|bill|owe|cost|charge|balance|debt|instal(l)?ments?|refund|direct debit)\b/i],
  ['date', /\b(due|by|until|before|deadline|date|on (mon|tue|wed|thu|fri|sat|sun))|\b\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}\b/i],
  ['council', /\b(council|tax)\b/i],
  ['home', /\b(home|house|property|address|flat|rent|landlord|repair)\b/i],
];

export function categorize(text: string): Category {
  for (const [cat, re] of CATEGORY_RULES) if (re.test(text)) return cat;
  return 'other';
}

/** Turn one row of model output into a line. Accepts plain lines and the older "category | line". */
export function parseStreamLine(raw: string): Omit<EasyLine, 'source'> | null {
  // Strip list markers only ("- ", "* ", "1. ", "2) "), never a number that starts the sentence.
  let text = raw.trim().replace(/^(?:[-*•]\s+|\d{1,2}[.)]\s+)/, '');
  const bar = text.indexOf('|');
  if (bar >= 0 && bar < 15) text = text.slice(bar + 1).trim();
  text = text.replace(/\*\*/g, '').trim();
  if (!text || /^(category|line)$/i.test(text)) return null;
  if (text.endsWith(':')) return null; // a heading, not a line
  if (!/[a-z]/i.test(text)) return null;
  // Raw model tokens that leaked into the text ("<0x00>") mean the line is broken.
  if (/<0x[0-9a-f]{2}>|<\/?s>|<unk>/i.test(text)) return null;
  // Greetings, sign-offs and letterheads are not Easy Read lines.
  if (/^(dear|yours|kind regards|best wishes|regards|thank you|thanks)\b/i.test(text)) return null;
  if (!/[.!?]$/.test(text) && text.split(/\s+/).length <= 4) return null;
  return { category: categorize(text), text };
}

/** Find the letter sentence a line most likely came from, by shared words. No AI. */
export function bestSource(line: string, sourceText: string): string {
  const words = (s: string) => new Set(s.toLowerCase().match(/[a-z0-9£.,/]+/g)?.filter((w) => w.length > 2) ?? []);
  const lw = words(line);
  let best = '';
  let bestScore = 0;
  for (const sentence of sourceText.split(/(?<=[.!?])\s+|\n+/)) {
    const sw = words(sentence);
    let shared = 0;
    lw.forEach((w) => sw.has(w) && shared++);
    const score = shared / Math.max(lw.size, 1);
    if (score > bestScore) {
      bestScore = score;
      best = sentence.trim();
    }
  }
  return bestScore >= 0.3 ? best : '';
}

async function streamLines(prompt: string, where: Where, onLine: (l: EasyLine) => void): Promise<{ lines: EasyLine[]; source: string }> {
  const sourceText = prompt.slice(prompt.lastIndexOf('LETTER:\n') + 8);
  const ctl = new AbortController();
  const res = await stallGuard(letterModel(where, {}, {}, false, ctl.signal).generateContentStream(prompt, { signal: ctl.signal }), ctl);
  const lines: EasyLine[] = [];
  let buffer = '';
  const emit = (raw: string) => {
    const l = parseStreamLine(raw);
    if (!l) return;
    const line = { ...l, source: bestSource(l.text, sourceText) };
    lines.push(line);
    onLine(line);
  };
  let raw = '';
  const it = res.stream[Symbol.asyncIterator]();
  for (;;) {
    // Watchdog: the on-device model has been seen to hang with no output.
    const next = await stallGuard(it.next(), ctl);
    if (next.done) break;
    const text = next.value.text();
    raw += text;
    buffer += text;
    const rows = buffer.split('\n');
    buffer = rows.pop() ?? '';
    rows.forEach(emit);
  }
  emit(buffer);
  if (import.meta.env.DEV) console.debug('[easyread] raw stream output:\n' + raw);
  const final = await res.response;
  return { lines, source: String(final.inferenceSource ?? where) };
}

// Longest the model may go without writing anything (the first words include reading the photo).
const STALL_MS = 60_000;

/**
 * The facts step sometimes misses the main payment. If no action has a date, add the
 * Easy Read line that says what to pay and when. Its values are checked like any line.
 */
export function withDeadlineAction(actions: LetterFacts['actions'], lines: string[]): LetterFacts['actions'] {
  if (actions.some((a) => a.by)) return actions;
  const line = lines.find((l) => findDates(l).length && /\b(pay|paid|payment|due|instal)/i.test(l));
  if (!line || actions.some((a) => a.what === line.replace(/\.$/, ''))) return actions;
  return [{ what: line.replace(/\.$/, ''), by: findDates(line)[0], amount: findMoney(line)[0] ?? '' }, ...actions];
}

export function withTimeout<T>(p: Promise<T>, ms: number, message: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  return Promise.race([
    p.finally(() => clearTimeout(timer)),
    new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(message)), ms);
    }),
  ]);
}

export async function makeEasyRead(
  sourceText: string,
  where: Where,
  onLine: (l: EasyLine) => void,
  onFacts: (f: LetterFacts) => void,
  onRetry: () => void,
): Promise<RunResult> {
  const start = performance.now();

  // The on-device model answers one request at a time, so start the streamed lines first:
  // the reader sees words within seconds, and the action card fills in after.
  const linesJob = streamLines(STREAM_PROMPT + sourceText, where, onLine);
  // This waits in line behind the streamed lines, so its limit is generous. If it fails,
  // the Easy Read lines still show and the action card is built from them.
  const factsJob = withAbort(180_000, 'Finding what to do took too long.', (signal) =>
    jsonModel(where, factsSchema, false, signal).generateContent(FACTS_PROMPT + sourceText, { signal }),
  )
    .then((r) => parseJson<LetterFacts>(r.response.text()))
    .catch((e): LetterFacts => {
      console.warn('[easyread] facts step failed', e);
      return { senderType: 'other', actions: [], contacts: [], dates: [], amounts: [], unsure: ['facts step failed'] };
    })
    .then((f) => {
      onFacts(f);
      return f;
    });
  let { lines, source } = await linesJob;

  // The small model sometimes stops after one line. Try once more.
  if (lines.length < MIN_LINES && sourceText.length > 300) {
    onRetry();
    const again = await streamLines(STREAM_PROMPT.replace('Rewrite this letter', 'Rewrite ALL of this letter, every part,') + sourceText, where, onLine);
    lines = again.lines;
    source = again.source;
  }

  return { sourceText, facts: await factsJob, lines, inferenceSource: source, ms: Math.round(performance.now() - start) };
}
