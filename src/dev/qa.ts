// Dev QA runner: runs test letters through the real on-device pipeline and checks the
// results against known values. Open http://localhost:5173/dev/qa.html in Chrome with Gemini Nano.
// Real sample photos live in test-photos/ (gitignored); cases without a file are skipped.
import { appearsIn, checkValues, disputedValues, findAmounts, findDates, findMissed, findMoney, findPhones, lintLine, restoreValues } from '../checks';
import { makeEasyRead, prepareDevice, readValues, transcribe, withDeadlineAction, withTimeout } from '../pipeline';
import { matchPicture } from '../pictures/vocab';
import { sharpness, MIN_SHARPNESS } from '../photoQuality';
import { SAMPLES } from '../samples';
import { makeLetterPhoto } from './fakePhoto';

interface Case {
  id: string;
  kind: 'text' | 'photo';
  /** Text input, or a URL to a photo, or a synthetic photo of a sample. */
  text?: string;
  url?: string;
  fake?: { sample: string; style: 'phone' | 'blurry' };
  /** Values printed on the letter. Each must be read exactly, and nothing else may be shown as a value. */
  truth: string[];
  /** Something the action card must contain (lower case). */
  mustDo?: string[];
  expectReject?: boolean;
}

const sample = (id: string) => SAMPLES.find((s) => s.id === id)!.text;

const CASES: Case[] = [
  { id: 'text: council tax', kind: 'text', text: sample('council-tax'), truth: ['£1,250.00', '£125.00', '14 December 2026', '£70'], mustDo: ['14 december 2026'] },
  { id: 'text: GP blood test', kind: 'text', text: sample('gp-appointment'), truth: ['2 December 2026'], mustDo: ['2 december 2026'] },
  { id: 'text: energy arrears', kind: 'text', text: sample('energy-debt'), truth: ['£312.47', '5 January 2027'], mustDo: ['5 january 2027'] },
  { id: 'fake phone: council tax', kind: 'photo', fake: { sample: 'council-tax', style: 'phone' }, truth: ['£1,250.00', '£125.00', '14 December 2026', '£70'], mustDo: ['14 december 2026'] },
  { id: 'fake phone: energy', kind: 'photo', fake: { sample: 'energy-debt', style: 'phone' }, truth: ['£312.47', '5 January 2027'], mustDo: ['5 january 2027'] },
  { id: 'fake blurry: GP', kind: 'photo', fake: { sample: 'gp-appointment', style: 'blurry' }, truth: [], expectReject: true },
  { id: 'real sample: council tax bill', kind: 'photo', url: '/test-photos/pages/council-tax-bill.png', truth: ['1051.14', '106.14', '105.00', '232.00', '25/04/2025', '25/05/2025', '25/01/2026', '05-FEB-2025', '2698.59', '674.65', '972.80', '2099.24', '599.35', '01-APR-2025', '31-MAR-2026', '04/02/2025'], mustDo: ['25/04/2025'] },
  { id: 'real sample: benefit ending', kind: 'photo', url: '/test-photos/pages/benefit-ending.png', truth: ['14 November 2023', '0800 917 2222', '0800 917 7777', '0800 121 4433', '0800 121 4493'] },
  { id: 'real sample: benefit award', kind: 'photo', url: '/test-photos/pages/benefit-award.png', truth: ['£57.45', '£58.30', '01 January 2018', '01 January 2020', '01 April 2018', '04 July 2018'] },
  { id: 'real sample: hospital letter 1', kind: 'photo', url: '/test-photos/pages/hospital-letter-1.png', truth: ['01/05/2017', '05/04/17', '1 May 2017', '01/01/1960', '(01234) 567890', '(01234) 569870', '077 7777 777', '(01234) 956412'] },
  { id: 'real sample: hospital letter 2', kind: 'photo', url: '/test-photos/pages/hospital-letter-2.png', truth: [] },
  { id: 'real sample: hospital letter 3', kind: 'photo', url: '/test-photos/pages/hospital-letter-3.png', truth: [] },
];

interface Result {
  id: string;
  ok: boolean;
  notes: string[];
  secs: Record<string, number>;
  lines: string[];
  actions: string[];
  transcriptRecall?: string;
}

const results: Result[] = [];
const $ = (s: string) => document.querySelector<HTMLElement>(s)!;
const sec = (t: number) => Math.round((performance.now() - t) / 100) / 10;
const sameValue = (a: string, b: string) => appearsIn(a, b) || appearsIn(b, a) || appearsIn(a.replace(/[£$€]/g, ''), b.replace(/[£$€]/g, ''));

async function loadPhoto(c: Case): Promise<File | null> {
  if (c.fake) return makeLetterPhoto(sample(c.fake.sample), c.fake.style);
  const r = await fetch(c.url!);
  if (!r.ok || !r.headers.get('content-type')?.startsWith('image/')) return null;
  const b = await r.blob();
  return new File([b], c.url!.split('/').pop()!, { type: b.type });
}

async function runCase(c: Case): Promise<Result> {
  const res: Result = { id: c.id, ok: true, notes: [], secs: {}, lines: [], actions: [] };
  const fail = (n: string) => {
    res.ok = false;
    res.notes.push('❌ ' + n);
  };
  const note = (n: string) => res.notes.push(n);
  const t0 = performance.now();
  // When we have the full letter text, every value in it is known truth (dates, money, phones).
  const known = c.text ?? (c.fake ? sample(c.fake.sample) : '');
  if (known) c.truth = [...new Set([...c.truth, ...findDates(known), ...findMoney(known), ...findPhones(known)])];
  let source = c.text ?? '';
  let disputed: string[] = [];

  if (c.kind === 'photo') {
    const photo = await loadPhoto(c);
    if (!photo) {
      note('skipped: test photo not found (test-photos/ is local only)');
      return res;
    }
    const sharp = await sharpness(photo);
    res.secs.sharpness = Math.round(sharp);
    if (sharp < MIN_SHARPNESS) {
      if (c.expectReject) note('✅ rejected as not clear');
      else fail(`rejected as blurry (sharpness ${Math.round(sharp)})`);
      return res;
    }
    if (c.expectReject) fail(`blurry photo was NOT rejected (sharpness ${Math.round(sharp)})`);
    const tr = performance.now();
    source = await withTimeout(transcribe(photo, 'device'), 120_000, 'transcribe timed out');
    res.secs.read = sec(tr);
    const values = await withTimeout(readValues(photo, 'device'), 90_000, 'readValues timed out');
    disputed = disputedValues(source, values);
    if (disputed.length) note(`second read disagreed on: ${disputed.join(', ')}`);
    const found = c.truth.filter((v) => appearsIn(source, v) || appearsIn(source.replace(/[£]/g, ''), v.replace(/[£]/g, '')));
    res.transcriptRecall = `${found.length}/${c.truth.length}`;
    const missing = c.truth.filter((v) => !found.includes(v));
    if (missing.length) note(`photo reading missed or misread: ${missing.join(', ')}`);
  }

  let first = 0;
  const tw = performance.now();
  const r = await withTimeout(
    makeEasyRead(source, 'device', () => (first ||= sec(tw)), () => {}, () => note('retried: too few lines')),
    180_000,
    'Easy Read timed out',
  );
  res.secs.firstLine = first;
  res.secs.write = sec(tw);
  res.secs.total = sec(t0);

  const restore = (s: string) => restoreValues(source, s ?? '').text;
  const lines = r.lines.map((l) => restore(l.text));
  res.lines = lines.map((l, i) => `[${matchPicture(l, r.lines[i].category)}] ${l}`);
  r.facts.actions = withDeadlineAction(r.facts.actions ?? [], r.lines.map((l) => restoreValues(source, l.text).text));
  res.actions = (r.facts.actions ?? []).map((a) => [a.what, a.by && `by ${restore(a.by)}`, a.amount && restore(a.amount)].filter(Boolean).join(' · '));

  // 1. Every value shown must be in the letter, or carry a "Check this" badge.
  const shown = [...lines, ...(r.facts.actions ?? []).flatMap((a) => [restore(a.by), restore(a.amount)])];
  for (const s of shown) {
    for (const v of checkValues(source, s)) {
      const flagged = !v.ok || disputed.some((d) => sameValue(d, v.value));
      // 2. With known truth: a wrong value that is NOT flagged is the worst failure.
      if (c.truth.length && ![...c.truth].some((t) => sameValue(t, v.value))) {
        if (flagged) note(`wrong or unknown value shown but flagged: ${v.value}`);
        else fail(`WRONG VALUE SHOWN WITHOUT A BADGE: ${v.value}`);
      }
    }
  }
  // 3. Action card must have the key deadline.
  for (const m of c.mustDo ?? []) {
    if (!res.actions.join(' ').toLowerCase().includes(m)) fail(`action card missing "${m}"`);
  }
  // 4. Easy Read style.
  if (lines.length === 0) fail('no Easy Read lines');
  if (lines.length > 14) note(`long: ${lines.length} lines (asked for 12 or fewer)`);
  const lint = lines.flatMap((l) => lintLine(l).map((i) => i.rule));
  const counts = lint.reduce<Record<string, number>>((a, k) => ((a[k] = (a[k] ?? 0) + 1), a), {});
  if (lint.length) note(`style issues: ${Object.entries(counts).map(([k, n]) => `${k}×${n}`).join(', ')}`);
  // 5. Omissions.
  const missed = findMissed(source, shown.join('\n'));
  if (missed.length) note(`letter values not mentioned: ${missed.slice(0, 6).join(', ')}${missed.length > 6 ? '…' : ''}`);
  // 6. Banned reassurance.
  if (lines.some((l) => lintLine(l).some((i) => i.rule === 'banned-phrase'))) fail('false reassurance phrase');
  // 7. Placeholder dates must not become real dates.
  if (/DD Month YYYY/i.test(source) && shown.some((s) => findDates(s).length && !findDates(source).some((d) => appearsIn(s, d)))) fail('invented a date for a placeholder');
  void findAmounts;
  return res;
}

function render() {
  $('#out').innerHTML = results
    .map(
      (r) => `<section class="${r.ok ? 'pass' : 'fail'}">
      <h2>${r.ok ? '✅' : '❌'} ${r.id}</h2>
      <p class="t">${Object.entries(r.secs).map(([k, v]) => `${k}: ${v}`).join(' · ')}${r.transcriptRecall ? ` · values read exactly: ${r.transcriptRecall}` : ''}</p>
      <ul>${r.notes.map((n) => `<li>${n}</li>`).join('')}</ul>
      <details><summary>Output</summary><p><b>Do:</b> ${r.actions.join(' | ') || '—'}</p><ol>${r.lines.map((l) => `<li>${l}</li>`).join('')}</ol></details>
    </section>`,
    )
    .join('');
  $('#sum').textContent = `${results.filter((r) => r.ok).length} of ${results.length} passed`;
}

async function runAll(only?: string[]) {
  ($('#run') as HTMLButtonElement).disabled = true;
  results.length = 0;
  await prepareDevice(() => {});
  for (const c of CASES.filter((c) => !only || only.includes(c.id))) {
    $('#sum').textContent = `Running: ${c.id}`;
    try {
      results.push(await runCase(c));
    } catch (e) {
      results.push({ id: c.id, ok: false, notes: [`❌ crashed: ${(e as Error).message}`], secs: {}, lines: [], actions: [] });
    }
    render();
  }
  ($('#run') as HTMLButtonElement).disabled = false;
  (window as unknown as { __qaDone: boolean }).__qaDone = true;
}

$('#run').addEventListener('click', () => runAll());
Object.assign(window, { __qa: results, __qaRun: runAll, __qaCases: CASES.map((c) => c.id) });
