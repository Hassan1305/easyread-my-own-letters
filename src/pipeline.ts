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

const linesSchema = Schema.object({
  properties: {
    lines: Schema.array({
      items: Schema.object({
        properties: {
          text: Schema.string(),
          category: Schema.enumString({ enum: [...CATEGORIES] }),
          source: Schema.string(),
        },
      }),
    }),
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

const EASY_READ_PROMPT = `Rewrite this letter in Easy Read English for an adult with a learning disability.
Rules for every line:
- 12 words or fewer. One idea per line.
- Simple everyday words. Speak to the reader as "you".
- Write numbers as digits. Copy dates and money amounts exactly as they are in the letter.
- Do not use colons, semicolons, dashes or brackets. Use few commas.
- Never say "you do not need to do anything" or "do not worry".
- Put the most important thing first: what the reader must do, and by when.
For each line also give:
- category: one of ${CATEGORIES.join(', ')}.
- source: the sentence from the letter this line comes from, copied exactly.
Leave out addresses, reference numbers and legal small print unless the reader needs them.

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

export async function makeEasyRead(sourceText: string, where: Where, onStep: (s: string) => void): Promise<RunResult> {
  const start = performance.now();

  onStep('Finding what to do and writing the Easy Read version');
  // Both steps only need the letter text, so run them together.
  const [factsRes, linesRes] = await Promise.all([
    jsonModel(where, factsSchema).generateContent(FACTS_PROMPT + sourceText),
    jsonModel(where, linesSchema).generateContent(EASY_READ_PROMPT + sourceText),
  ]);
  const facts = parseJson<LetterFacts>(factsRes.response.text());
  let lines = parseJson<{ lines: EasyLine[] }>(linesRes.response.text()).lines.filter((l) => l.text?.trim());

  // The small model sometimes stops after one line. Try once more.
  if (lines.length < MIN_LINES && sourceText.length > 300) {
    onStep('Trying again to get the whole letter');
    const retry = await jsonModel(where, linesSchema).generateContent(
      EASY_READ_PROMPT.replace('Rewrite this letter', 'Rewrite ALL of this letter, every part,') + sourceText,
    );
    const again = parseJson<{ lines: EasyLine[] }>(retry.response.text()).lines.filter((l) => l.text?.trim());
    if (again.length > lines.length) lines = again;
  }

  return {
    sourceText,
    facts,
    lines,
    inferenceSource: String(linesRes.response.inferenceSource ?? where),
    ms: Math.round(performance.now() - start),
  };
}
