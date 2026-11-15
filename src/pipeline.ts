import { Schema, type GenerativeModel, type Part } from 'firebase/ai';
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

function jsonModel(where: Where, schema: Schema): GenerativeModel {
  return letterModel(
    where,
    { promptOptions: { responseConstraint: schema } },
    { generationConfig: { responseMimeType: 'application/json', responseSchema: schema } },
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
  await letterModel('device').initializeDeviceModel(onProgress);
}

export async function transcribe(file: File, where: Where): Promise<string> {
  if (!['image/jpeg', 'image/png'].includes(file.type)) {
    throw new Error('Please use a JPEG or PNG photo.');
  }
  const res = await letterModel(where).generateContent([TRANSCRIBE_PROMPT, await fileToPart(file)]);
  return res.response.text().trim();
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
  const res = await jsonModel(where, valuesSchema).generateContent([VALUES_PROMPT, await fileToPart(file)]);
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
Leave out addresses, reference numbers, bands, percentages, tables of charges
and legal small print unless the reader needs them to act.

Write each line like this, one per row, and nothing else:
category | line
where category is one of: ${CATEGORIES.join(', ')}.

Example:
money | You need to pay £45.00.
date | Pay by 3 March 2027.

LETTER:
`;

/** Parse "category | text" into a line. Returns null for anything that is not a line. */
export function parseStreamLine(raw: string): Omit<EasyLine, 'source'> | null {
  const row = raw.trim().replace(/^[-*•\d.)\s]+/, '');
  const bar = row.indexOf('|');
  if (bar < 0) return null;
  const cat = row.slice(0, bar).trim().toLowerCase();
  const text = row.slice(bar + 1).trim();
  // Skip an echo of the format header ("category | line").
  if (!text || cat === 'category' || text.toLowerCase() === 'line') return null;
  return { category: (CATEGORIES as readonly string[]).includes(cat) ? (cat as Category) : 'other', text };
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
  const res = await letterModel(where).generateContentStream(prompt);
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
    const next = await withTimeout(it.next(), STALL_MS, 'The reader stopped. Please try again.');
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

const STALL_MS = 45_000;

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
  const factsJob = jsonModel(where, factsSchema)
    .generateContent(FACTS_PROMPT + sourceText)
    .then((r) => {
      const f = parseJson<LetterFacts>(r.response.text());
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
