import '@fontsource/atkinson-hyperlegible/400.css';
import '@fontsource/atkinson-hyperlegible/700.css';
import './style.css';
import { icon } from './icons';
import {
  checkValues,
  dateKey,
  disputedValues,
  findDates,
  findMissed,
  findMoney,
  findPhones,
  lintLine,
  moneyKey,
  restoreValues,
  type Fix,
  type ValueCheck,
} from './checks';
import { firebaseConfigured, type Where } from './firebase';
import { MIN_SHARPNESS, sharpness } from './photoQuality';
import { makeEasyRead, prepareDevice, readValues, transcribe, withDeadlineAction, type Category, type EasyLine, type LetterFacts, type RunResult } from './pipeline';
import { loadPictureLibrary, pictureFor } from './pictures/library';
import { SAMPLES } from './samples';

// Placeholder pictures until the reviewed picture library exists.
const PICTURES: Record<Category, string> = {
  money: '💷',
  health: '🩺',
  home: '🏠',
  benefits: '🤝',
  council: '🏛️',
  contact: '📞',
  date: '📅',
  warning: '⚠️',
  other: '📄',
};

const SAMPLE_PICTURES: Record<string, string> = { 'council-tax': 'council-tax', 'gp-appointment': 'blood-test', 'energy-debt': 'energy' };
const libPic = (id: string) => `/pictures/v1/small/${id}.jpg`;

const $ = <T extends HTMLElement>(sel: string) => document.querySelector<T>(sel)!;
const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

$('#app').innerHTML = `
<header class="bar">
  <button class="brand" id="home" aria-label="EasyRead home">
    <span class="logo">${icon('mail')}</span>
    <span>EasyRead</span>
  </button>
  <div class="bar-actions">
    <button id="privacy" class="chip device" aria-haspopup="dialog">${icon('lock')}<span>Private</span></button>
    <button id="settings" class="icon-btn" aria-label="Settings" aria-haspopup="dialog">${icon('sliders')}</button>
  </div>
</header>

<main>
  <!-- START -->
  <section id="start" class="view">
    ${firebaseConfigured ? '' : `<p class="banner">Developer note: Firebase is not set up. On-device works. Cloud will not.</p>`}
    <div class="hero-card">
      <img class="hero-pic" src="${libPic('letter')}" alt="">
      <h1 class="hero">Got a letter that is hard to read?</h1>
      <p class="lead">Take a photo of it.<br>I will make it easy to read.</p>
    </div>

    <div class="pick">
      <button class="tile primary" data-pick="camera">
        <span class="tile-icon">${icon('camera')}</span>
        <span>Take a photo</span>
      </button>
      <button class="tile" data-pick="gallery">
        <span class="tile-icon">${icon('image')}</span>
        <span>Choose a photo</span>
      </button>
    </div>
    <input id="camera" type="file" accept="image/jpeg,image/png" capture="environment" hidden>
    <input id="gallery" type="file" accept="image/jpeg,image/png" hidden>

    <button class="assure" id="assure" aria-haspopup="dialog">
      <span class="assure-icon">${icon('lock')}</span>
      <span class="row-txt">Your letter stays on this device</span>
      ${icon('chevron', 'chev')}
    </button>

    <h2 class="sub">Try a sample letter</h2>
    <div class="list">
      ${SAMPLES.map(
        (s) => `<button class="row sample" data-id="${s.id}">
          <img class="row-pic" src="${libPic(SAMPLE_PICTURES[s.id] ?? 'letter')}" alt="">
          <span class="row-txt">${esc(s.title)}</span>
          ${icon('chevron', 'chev')}
        </button>`,
      ).join('')}
      <details class="paste">
        <summary class="row">
          <span class="row-pic icon-pic">${icon('type')}</span>
          <span class="row-txt">Type or paste the letter</span>
          ${icon('down', 'chev')}
        </summary>
        <div class="paste-body">
          <label for="text" class="sr">Letter text</label>
          <textarea id="text" rows="7" placeholder="Paste the letter text here"></textarea>
          <p id="paste-msg" class="paste-msg" role="alert" hidden>Type or paste the letter first.</p>
          <button id="go-text" class="big-btn primary">Make it easy to read</button>
        </div>
      </details>
    </div>

    <h2 class="sub">For a good photo</h2>
    <ul class="tips">
      <li><span class="tip-icon">${icon('page')}</span>Put the letter flat</li>
      <li><span class="tip-icon">${icon('sun')}</span>Use good light</li>
      <li><span class="tip-icon">${icon('image')}</span>Get the whole page in</li>
    </ul>
  </section>

  <!-- LETTER -->
  <section id="letter" class="view" hidden>
    <button id="back" class="pill-btn">${icon('back')}New letter</button>
    <h1 class="page-title">Your letter</h1>

    <ol id="steps" class="steps" aria-label="Progress"></ol>

    <div id="problem" class="problem" hidden></div>

    <div id="waiting" class="waiting" hidden>
      <img id="wait-photo" alt="" hidden>
      <div>
        <p class="wait-title" id="wait-title">Reading your letter</p>
        <p id="wait-note">This can take about a minute.<br>Keep this page open.</p>
      </div>
    </div>

    <p id="not-to-you" class="not-to-you" hidden>${icon('alert')}<span>This letter was written to your doctor or another worker, not to you. Some lines may not be things you need to do. Ask someone you trust to read it with you.</span></p>

    <section id="action" class="action" hidden></section>

    <section id="easy" hidden>
      <h2 class="section-title">In Easy Read</h2>
      <ol id="lines" class="lines"></ol>
      <button id="more" class="ghost-btn more-btn" aria-expanded="false" aria-controls="lines" hidden></button>
      <p id="writing" class="writing" hidden><span class="dots" aria-hidden="true"></span> Writing more</p>
      <p id="checking" class="writing" hidden><span class="dots" aria-hidden="true"></span> Checking the dates and money in your photo</p>
      <button id="again" class="big-btn again-btn" hidden>${icon('mail')} Read another letter</button>
    </section>

    <p id="announce" class="sr" role="status" aria-live="polite"></p>

    <details id="dev" class="dev" hidden>
      <summary>Developer checks</summary>
      <div id="dev-body"></div>
    </details>
  </section>
</main>

<nav id="tools" class="tools" hidden aria-label="Letter tools">
  <button id="original-btn" class="tool">${icon('file')}<span>Original</span></button>
  <button id="speak" class="tool speak" aria-pressed="false">${icon('speaker')}<span>Read aloud</span></button>
  <button id="share" class="tool">${icon('chat')}<span>Ask someone</span></button>
</nav>

<footer class="foot">This helps you understand. It is not advice.</footer>

<dialog id="original-dlg" class="sheet" aria-labelledby="orig-title">
  <div class="sheet-head"><h2 id="orig-title">The original letter</h2><button class="icon-btn" data-close aria-label="Close">${icon('close')}</button></div>
  <img id="orig-photo" alt="Your photo of the letter" hidden>
  <pre id="orig-text"></pre>
</dialog>

<dialog id="settings-dlg" class="sheet" aria-labelledby="set-title">
  <div class="sheet-head"><h2 id="set-title">Settings</h2><button class="icon-btn" data-close aria-label="Close">${icon('close')}</button></div>
  <fieldset><legend>Background</legend>
    <div class="seg">
      <label><input type="radio" name="bg" value="white" checked><span class="swatch white"></span>Light</label>
      <label><input type="radio" name="bg" value="yellow"><span class="swatch yellow"></span>Yellow</label>
    </div>
  </fieldset>
  <fieldset><legend>Text size</legend>
    <div class="seg">
      <label><input type="radio" name="size" value="18" checked><span style="font-size:18px">A</span>Normal</label>
      <label><input type="radio" name="size" value="22"><span style="font-size:22px">A</span>Big</label>
      <label><input type="radio" name="size" value="26"><span style="font-size:26px">A</span>Bigger</label>
    </div>
  </fieldset>
  <fieldset><legend>Reading speed</legend>
    <div class="seg">
      <label><input type="radio" name="rate" value="0.8"><span aria-hidden="true">🐢</span>Slow</label>
      <label><input type="radio" name="rate" value="1" checked><span aria-hidden="true">🚶</span>Normal</label>
    </div>
  </fieldset>
</dialog>

<dialog id="privacy-dlg" class="sheet" aria-labelledby="priv-title">
  <div class="sheet-head"><h2 id="priv-title">Your letter is private</h2><button class="icon-btn" data-close aria-label="Close">${icon('close')}</button></div>
  <div class="priv">
    <div class="priv-box stay">
      <h3>${icon('phoneDevice')} Stays on this device</h3>
      <ul>
        <li>${icon('camera')}Your photo</li>
        <li>${icon('mail')}Your letter</li>
        <li>${icon('page')}The Easy Read</li>
        <li>${icon('speaker')}Reading aloud</li>
      </ul>
    </div>
    <div class="priv-box go">
      <h3>${icon('cloud')} Goes to Google</h3>
      <ul>
        <li>${icon('close')}Nothing from your letter</li>
        <li>${icon('hand')}Only if you say yes</li>
      </ul>
    </div>
  </div>
  <p class="small">The reading is done by Gemini Nano on this device, using Firebase AI Logic.</p>
</dialog>
`;

// ---------- state ----------

type StepId = 'photo' | 'read' | 'write' | 'check';
const STEP_LABELS: Record<StepId, string> = {
  photo: 'Check the photo',
  read: 'Read the letter',
  write: 'Make it easy to read',
  check: 'Check dates and money',
};

let photo: File | null = null;
let sourceText = '';
let result: RunResult | null = null;
let lines: EasyLine[] = [];
let facts: LetterFacts | null = null;
let disputed: string[] = [];
const fixes: Fix[] = [];
let running = false;
/** About how many lines show before "Show more". Lines with a date, money or phone number
 *  always show; lines with details nobody acts on (address, account number) wait behind the button. */
const SHORT = 8;
const DETAIL_LINE =
  /\b(sent to|addressed to|account number|reference|customer number|nhs number|national insurance|valuation band|band [a-h]\b|use this number|issued on|date of (this )?letter|is your name)/i;
let expanded = false;

// ---------- small helpers ----------

function show(view: 'start' | 'letter') {
  $('#start').hidden = view !== 'start';
  $('#letter').hidden = view !== 'letter';
  $('#tools').hidden = true;
  if (view === 'start') setChip('idle');
  window.scrollTo({ top: 0 });
}

function setSteps(ids: StepId[], current: StepId | null, done: StepId[]) {
  $('#steps').innerHTML = ids
    .map((id) => {
      const state = done.includes(id) ? 'done' : id === current ? 'now' : 'todo';
      const mark = state === 'done' ? icon('check') : '';
      return `<li class="${state}"><span class="dot" aria-hidden="true">${mark}</span>${STEP_LABELS[id]}${
        state === 'now' ? '<span class="progress"></span><span class="sr"> (working)</span>' : ''
      }</li>`;
    })
    .join('');
  $('#steps').hidden = ids.length === 0;
}

function setChip(where: Where | 'error' | 'idle') {
  const chip = $('#privacy');
  chip.className = `chip ${where === 'idle' ? 'device' : where}`;
  chip.innerHTML =
    where === 'cloud'
      ? `${icon('cloud')}<span>Cloud: you said yes</span>`
      : where === 'error'
        ? `${icon('alert')}<span>Not working</span>`
        : `${icon('lock')}<span>Private</span>`;
}

const isDisputed = (value: string) => {
  const k = dateKey(value) ?? moneyKey(value);
  return disputed.some((d) => (dateKey(d) ?? moneyKey(d)) === k);
};

function needsCheck(shown: string): boolean {
  return checkValues(sourceText, shown).some((c: ValueCheck) => !c.ok || isDisputed(c.value));
}

const CHECK_BADGE = `<span class="badge">${icon('alert')} Check this with someone</span>`;

function restore(s: string): string {
  const out = restoreValues(sourceText, s ?? '');
  fixes.push(...out.fixes);
  return out.text;
}

// ---------- rendering ----------

function addLine(raw: EasyLine) {
  const line = { ...raw, text: restore(raw.text) };
  lines.push(line);
  const i = lines.length - 1;
  const li = document.createElement('li');
  li.dataset.i = String(i);
  li.tabIndex = 0;
  li.innerHTML = lineHtml(line);
  if (isExtra(line.text, i)) li.classList.add('extra');
  $('#lines').append(li);
  $('#easy').hidden = false;
  $('#waiting').hidden = true;
  updateMore();
}

function lineHtml(line: EasyLine): string {
  // A reviewed picture from the library when there is one, otherwise the emoji.
  const url = pictureFor(line.text, line.category);
  const pic = url ? `<img src="${url}" alt="" loading="lazy">` : PICTURES[line.category] ?? PICTURES.other;
  return `<span class="pic${url ? ' has-img' : ''}" aria-hidden="true">${pic}</span>
    <span class="txt">${esc(line.text)}${needsCheck(line.text) ? CHECK_BADGE : ''}</span>`;
}

/** Re-draw the "Check this" badges after the second photo read has finished. */
function refreshBadges() {
  document.querySelectorAll<HTMLLIElement>('#lines li').forEach((li) => {
    const line = lines[Number(li.dataset.i)];
    if (line) li.innerHTML = lineHtml(line);
  });
  if (facts) renderFacts(facts);
}

function renderFacts(f: LetterFacts) {
  facts = f;
  for (const a of f.actions ?? []) {
    a.by = restore(a.by);
    a.amount = restore(a.amount);
    // "by" is only a deadline when it holds a real date.
    if (a.by && findDates(a.by).length === 0) {
      a.what = `${a.what}. ${a.by}`;
      a.by = '';
    }
  }
  // The facts step sometimes misses the main payment. If no action has a date, use the
  // Easy Read line that says what to pay and when (its values are checked like any line).
  f.actions = withDeadlineAction(f.actions ?? [], lines.map((l) => l.text));
  const actions = f.actions ?? [];
  const moneyLetter = ['bank', 'energy', 'council', 'benefits', 'water'].includes(f.senderType);
  $('#action').innerHTML = `
    <div class="action-head"><span class="action-icon">${icon('check')}</span><h2>What to do</h2></div>
    ${
      actions.length
        ? `<ul class="todo">${actions
            .map(
              (a) => `<li>
                <p class="what">${esc(capitalise(a.what))}</p>
                ${a.amount ? `<p class="amount">${esc(a.amount)}</p>` : ''}
                ${a.by ? `<p class="due">${icon('calendar')}<span>By <strong>${esc(a.by)}</strong></span></p>` : ''}
                ${needsCheck(`${a.by} ${a.amount}`) ? CHECK_BADGE : ''}
                ${a.by && !needsCheck(a.by) ? `<button class="small-btn remind" data-date="${esc(a.by)}" data-what="${esc(a.what)}">${icon('bell')} Remind me</button>` : ''}
              </li>`,
            )
            .join('')}</ul>`
        : `<p class="what">I am not sure what to do.<br>Ask someone you trust.</p>`
    }
    ${
      f.contacts?.length
        ? `<div class="contacts"><h3>Who to contact</h3>${f.contacts
            .map((c) => {
              const tel = c.replace(/[^\d+]/g, '');
              return /^\+?\d{9,}$/.test(tel)
                ? `<a class="small-btn" href="tel:${tel}">${icon('phone')} ${esc(c)}</a>`
                : `<p>${esc(c)}</p>`;
            })
            .join('')}</div>`
        : ''
    }
    ${moneyLetter ? `<p class="note">${icon('shield')}<span>If a letter asks for money or passwords, check with someone you trust.</span></p>` : ''}`;
  $('#action').hidden = false;
}

const capitalise = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function renderDev(r: RunResult) {
  const actions = r.facts.actions ?? [];
  const allText = [...lines.map((l) => l.text), ...actions.map((a) => `${a.by} ${a.amount}`)].join('\n');
  const missed = findMissed(sourceText, allText);
  const lint = lines.flatMap((l) => lintLine(l.text).map((i) => `“${l.text}” ${i.detail}`));
  const bad = lines.flatMap((l) => checkValues(sourceText, l.text).filter((c) => !c.ok).map((c) => c.value));
  $('#dev-body').innerHTML = `
    <p>Ran on: <b>${esc(r.inferenceSource)}</b> · ${(r.ms / 1000).toFixed(1)}s · ${lines.length} lines</p>
    <p>Values not in the letter: ${bad.length ? bad.map(esc).join(', ') : 'none ✅'}</p>
    <p>Photo reads disagree on: ${disputed.length ? disputed.map(esc).join(', ') : photo ? 'none ✅' : 'n/a (no photo)'}</p>
    <p>Re-formatted values put back: ${fixes.length ? fixes.map((f) => `${esc(f.from)} → ${esc(f.to)}`).join(', ') : 'none'}</p>
    <p>Things I might have missed: ${missed.length ? missed.map(esc).join(', ') : 'none ✅'}</p>
    <p>Style issues: ${lint.length ? `<br>${lint.map(esc).join('<br>')}` : 'none ✅'}</p>
    ${r.facts.unsure?.length ? `<p>Model unsure: ${r.facts.unsure.map(esc).join(', ')}</p>` : ''}`;
  $('#dev').hidden = false;

  // Show missed values to the user too: an omission can matter as much as a mistake.
  if (missed.length) {
    const p = document.createElement('p');
    p.className = 'missed';
    p.innerHTML = `${icon('search')}<span>The letter also says ${missed
      .map((m) => `<strong>${esc(m)}</strong>`)
      .join(', ')}. Tap <b>Original</b> to see where.`;
    $('#easy').append(p);
  }
}

function showProblem(html: string, actions: string) {
  $('#waiting').hidden = true;
  $('#problem').innerHTML = `${html}<div class="row">${actions}</div>`;
  $('#problem').hidden = false;
  // Move focus to the message so screen reader and keyboard users hear it straight away.
  const h = $('#problem').querySelector<HTMLElement>('h2');
  if (h) {
    h.tabIndex = -1;
    h.focus();
  }
}

/** One short message for screen readers, instead of reading every line as it streams in. */
function announce(msg: string) {
  $('#announce').textContent = '';
  setTimeout(() => ($('#announce').textContent = msg), 50);
}

function showWaiting(title: string, note: string) {
  const img = $<HTMLImageElement>('#wait-photo');
  if (photo) {
    img.src = URL.createObjectURL(photo);
    img.hidden = false;
  } else img.hidden = true;
  $('#wait-title').textContent = title;
  $('#wait-note').innerHTML = note;
  $('#waiting').hidden = false;
}

// Warnings and time limits always show, even without a date or amount.
const WARNING_LINE = /\b(must|penalty|fine[ds]?|court|bailiffs?|within \d+ (days|weeks)|do not ignore|deadline|stop(ped)? your|end your)\b/i;
const isKeyLine = (text: string) =>
  findDates(text).length > 0 ||
  findMoney(text).length > 0 ||
  findPhones(text).length > 0 ||
  WARNING_LINE.test(text) ||
  needsCheck(text);

/** Keep the Easy Read short: show the first lines and every line with a value; the rest wait behind a button. */
function updateMore() {
  const extra = [...document.querySelectorAll<HTMLLIElement>('#lines li.extra')];
  extra.forEach((li) => (li.hidden = !expanded));
  const btn = $<HTMLButtonElement>('#more');
  btn.hidden = extra.length === 0;
  btn.setAttribute('aria-expanded', String(expanded));
  btn.innerHTML = expanded
    ? `${icon('up')} Show fewer lines`
    : `${icon('down')} Show ${extra.length} more ${extra.length === 1 ? 'line' : 'lines'}`;
}

function isExtra(text: string, i: number): boolean {
  if (i < 2) return false; // the first lines say who the letter is from and what it is about
  if (DETAIL_LINE.test(text) && !needsCheck(text)) return true;
  if (isKeyLine(text)) return false;
  const shown = document.querySelectorAll('#lines li:not(.extra)').length;
  return shown >= SHORT;
}

const visibleLines = () => [...document.querySelectorAll<HTMLLIElement>('#lines li')].filter((li) => !li.hidden);

// ---------- the main flow ----------

function reset() {
  sourceText = '';
  result = null;
  lines = [];
  facts = null;
  disputed = [];
  fixes.length = 0;
  $('#lines').innerHTML = '';
  $('#action').hidden = true;
  $('#easy').hidden = true;
  $('#dev').hidden = true;
  $('#problem').hidden = true;
  $('#not-to-you').hidden = true;
  $('#easy').querySelectorAll('.missed').forEach((n) => n.remove());
  $('#waiting').hidden = true;
  $('#again').hidden = true;
  $('#more').hidden = true;
  expanded = false;
  stopSpeaking();
}

/** The cloud answered but refused (bad key, App Check, billing): not the reader's internet. */
function cloudSetupProblem(msg: string): boolean {
  return navigator.onLine && /API_KEY_INVALID|API key not valid|PERMISSION_DENIED|app-?check|billing|\[40[13] /i.test(msg);
}

async function run(input: { photo?: File; text?: string }, where: Where = 'device') {
  if (running) return;
  running = true;
  let alive = true;
  reset();
  photo = input.photo ?? null;
  show('letter');
  const steps: StepId[] = photo ? ['photo', 'read', 'write', 'check'] : ['write', 'check'];
  const done: StepId[] = [];
  const step = (id: StepId | null) => setSteps(steps, id, done);
  setChip(where === 'cloud' ? 'cloud' : 'idle');

  try {
    if (photo && !(await isReadablePhoto(photo))) {
      setSteps([], null, []);
      showProblem(
        `<h2>${icon('image')} This file does not work</h2>
         <p>Please use a photo of the letter.</p>
         <p>If it is an iPhone photo, take a screenshot of it and use that.</p>`,
        `<button class="big-btn primary" data-pick="camera">${icon('camera')} Take a photo</button>`,
      );
      return;
    }
    if (photo) {
      showWaiting('Reading your letter', 'This can take about a minute.<br>Keep this page open.');
      announce('Reading your letter. This can take about a minute.');
    } else {
      showWaiting('Making it easy to read', 'This takes a few seconds.');
      announce('Making it easy to read.');
    }
    await pictureLib; // so every line gets its drawn picture, not a stand-in emoji
    if (where === 'device') {
      await prepareDevice(() => {});
    }

    if (photo) {
      step('photo');
      const sharp = await sharpness(photo);
      console.info(`[easyread] photo sharpness ${sharp.toFixed(0)} (min ${MIN_SHARPNESS})`);
      if (sharp < MIN_SHARPNESS) {
        setSteps([], null, []);
        showProblem(
          `<h2>${icon('camera')} This photo is not clear</h2>
           <p>I cannot read it well enough to be safe.</p>
           <p>Put the letter flat, in good light, and take it again.</p>`,
          `<button class="big-btn primary" data-pick="camera">${icon('camera')} Take it again</button>`,
        );
        return;
      }
      done.push('photo');
      step('read');
      const tRead = performance.now();
      sourceText = await transcribe(photo, where, (chars) => {
        const progress = $('#steps').querySelector('li.now .progress');
        if (progress) progress.textContent = ` · ${Math.round(chars / 6)} words`;
      });
      console.info(`[easyread] read photo ${((performance.now() - tRead) / 1000).toFixed(1)}s`);
      done.push('read');
    } else {
      sourceText = input.text ?? '';
    }

    $('#not-to-you').hidden = !writtenToSomeoneElse(sourceText);
    step('write');
    $('#writing').hidden = false;
    result = await makeEasyRead(
      sourceText,
      where,
      (l) => addLine(l),
      (f) => alive && renderFacts(f),
      () => {
        $('#lines').innerHTML = '';
        lines = [];
        updateMore();
      },
    );
    $('#writing').hidden = true;
    done.push('write');
    step('check');
    result.lines = lines;
    if (!facts) renderFacts(result.facts);
    $('#tools').hidden = false;
    const shown = visibleLines().length;
    announce(`Your Easy Read is ready. What to do is at the top. Then ${shown} lines.`);

    // Second, separate read of only the dates and money in the photo, done after the
    // Easy Read is on screen so the reader is not kept waiting. Disagreements become badges.
    if (photo) {
      $('#checking').hidden = false;
      const tCheck = performance.now();
      try {
        const values = await readValues(photo, where);
        disputed = disputedValues(sourceText, values);
      } catch (e) {
        // If the check cannot run, do not pretend it passed: flag every value.
        console.warn(e);
        disputed = [...findDates(sourceText), ...findMoney(sourceText)];
      }
      console.info(`[easyread] number check ${((performance.now() - tCheck) / 1000).toFixed(1)}s`);
      $('#checking').hidden = true;
      refreshBadges();
      if (document.querySelector('.badge')) announce('Some dates or money need checking. Look for: Check this with someone.');
    }
    renderDev(result);
    done.push('check');
    step(null);
    setTimeout(() => setSteps([], null, []), 1200);
    setChip(where);
    $('#tools').hidden = false;
    $('#again').hidden = false;
  } catch (err) {
    console.error(err);
    // Work still running in the background (the action card) must not appear under the error.
    alive = false;
    $('#action').hidden = true;
    $('#writing').hidden = true;
    $('#checking').hidden = true;
    $('#waiting').hidden = true;
    setSteps([], null, []);
    setChip('error');
    const msg = err instanceof Error ? err.message : String(err);
    const canCloud = where === 'device' && firebaseConfigured;
    showProblem(
      where === 'device'
        ? `<h2>${icon('alert')} I could not read it on this device</h2>
           <p>This device may not have the private reader.</p>
           ${canCloud ? '<p>I can use Google cloud instead. That sends your letter to Google.</p>' : ''}
           <details class="small"><summary>Details</summary>${esc(msg)}</details>`
        : cloudSetupProblem(msg)
          ? `<h2>${icon('alert')} Google cloud is not working right now</h2>
           <p>This is a problem on our side, not yours.</p>
           <p>Please try again later, or ask someone to read the letter with you.</p>
           <details class="small"><summary>Details</summary>${esc(msg)}</details>`
          : `<h2>${icon('alert')} I could not reach Google cloud</h2>
           <p>Check the internet is on, then try again.</p>
           <details class="small"><summary>Details</summary>${esc(msg)}</details>`,
      `<button class="big-btn primary" id="retry">Try again</button>
       ${canCloud ? `<button class="big-btn" id="use-cloud">${icon('cloud')} Use Google cloud</button>` : ''}`,
    );
    $('#retry').onclick = () => run(input, where);
    const cloudBtn = document.querySelector<HTMLButtonElement>('#use-cloud');
    if (cloudBtn) cloudBtn.onclick = () => run(input, 'cloud');
  } finally {
    running = false;
  }
}

// ---------- events ----------

for (const id of ['#camera', '#gallery']) {
  $<HTMLInputElement>(id).addEventListener('change', (e) => {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (file) run({ photo: file });
  });
}

document.querySelectorAll<HTMLButtonElement>('.sample').forEach((b) =>
  b.addEventListener('click', () => {
    const s = SAMPLES.find((x) => x.id === b.dataset.id);
    if (s) run({ text: s.text });
  }),
);

$('#go-text').addEventListener('click', () => {
  const text = $<HTMLTextAreaElement>('#text').value.trim();
  $('#paste-msg').hidden = Boolean(text);
  if (text) run({ text });
  else $('#text').focus();
});

// Photo buttons open the hidden file inputs (buttons work with keyboard and switch access).
document.addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>('[data-pick]');
  if (b) $<HTMLInputElement>(`#${b.dataset.pick}`).click();
});

/** Only JPEG and PNG photos that the browser can open. */
function writtenToSomeoneElse(text: string): boolean {
  return /^\s*dear\s+(dr\.?|doctor|colleague|gp)\b/im.test(text) || /\bthis letter is for your gp\b/i.test(text);
}

async function isReadablePhoto(file: File): Promise<boolean> {
  if (!['image/jpeg', 'image/png'].includes(file.type)) return false;
  try {
    (await createImageBitmap(file)).close();
    return true;
  } catch {
    return false;
  }
}

for (const id of ['#back', '#home', '#again']) {
  $(id).addEventListener('click', () => {
    if (running) return;
    stopSpeaking();
    show('start');
    $('.hero').tabIndex = -1;
    $('.hero').focus();
  });
}

$('#more').addEventListener('click', () => {
  expanded = !expanded;
  updateMore();
  if (expanded) document.querySelector<HTMLElement>('#lines li.extra')?.focus();
});

// Tap a line: show the original with the sentence it came from.
$('#lines').addEventListener('click', (e) => {
  const li = (e.target as HTMLElement).closest('li');
  if (li) openOriginal(lines[Number(li.dataset.i)]?.source);
});
$('#lines').addEventListener('keydown', (e) => {
  const li = (e.target as HTMLElement).closest('li');
  if (li && (e.key === 'Enter' || e.key === ' ')) {
    e.preventDefault();
    openOriginal(lines[Number(li.dataset.i)]?.source);
  }
});

function openOriginal(highlight?: string) {
  const img = $<HTMLImageElement>('#orig-photo');
  if (photo) {
    img.src = URL.createObjectURL(photo);
    img.hidden = false;
  } else img.hidden = true;
  const src = highlight?.trim() ?? '';
  const at = src ? sourceText.indexOf(src) : -1;
  $('#orig-text').innerHTML =
    at >= 0 ? esc(sourceText.slice(0, at)) + `<mark>${esc(src)}</mark>` + esc(sourceText.slice(at + src.length)) : esc(sourceText);
  $<HTMLDialogElement>('#original-dlg').showModal();
  $('#orig-text').querySelector('mark')?.scrollIntoView({ block: 'center' });
}
$('#original-btn').addEventListener('click', () => openOriginal());

// Read aloud with the browser's own voice, so letter text stays on the device.
function setSpeakButton(on: boolean) {
  $('#speak').setAttribute('aria-pressed', String(on));
  $('#speak').innerHTML = on ? `${icon('stop')}<span>Stop</span>` : `${icon('speaker')}<span>Read aloud</span>`;
}
function stopSpeaking() {
  speechSynthesis.cancel();
  document.querySelectorAll('#lines li.speaking').forEach((x) => x.classList.remove('speaking'));
  setSpeakButton(false);
}
$('#speak').addEventListener('click', () => {
  if (speechSynthesis.speaking) return stopSpeaking();
  const rate = Number(settings.rate);
  // Read what is on screen: the action card, then the lines the person can see.
  const items = visibleLines();
  const parts: { text: string; li?: HTMLLIElement }[] = [
    ...(facts?.actions ?? []).map((a) => ({ text: [a.what, a.by && `By ${a.by}`, a.amount].filter(Boolean).join('. ') })),
    ...items.map((li) => ({ text: lines[Number(li.dataset.i)]?.text ?? '', li })),
  ];
  parts.forEach(({ text, li }, i) => {
    const u = new SpeechSynthesisUtterance(text);
    u.rate = rate;
    u.lang = 'en-GB';
    u.onstart = () => {
      items.forEach((x) => x.classList.remove('speaking'));
      li?.classList.add('speaking');
      li?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    };
    u.onend = () => {
      li?.classList.remove('speaking');
      if (i === parts.length - 1) setSpeakButton(false);
    };
    speechSynthesis.speak(u);
  });
  setSpeakButton(true);
});

// Share only the action card, chosen by the user.
$('#share').addEventListener('click', async () => {
  const todo = (facts?.actions ?? []).map((a) => [capitalise(a.what), a.by && `By ${a.by}`, a.amount].filter(Boolean).join('. '));
  const body = `Can you help me with a letter?\n${(todo.length ? todo : lines.slice(0, 5).map((l) => l.text)).join('\n')}`;
  if (navigator.share) await navigator.share({ text: body }).catch(() => {});
  else {
    await navigator.clipboard.writeText(body);
    $('#share').innerHTML = `${icon('check')}<span>Copied</span>`;
    setTimeout(() => ($('#share').innerHTML = `${icon('chat')}<span>Ask someone</span>`), 2000);
  }
});

// Remind me: a calendar file made on the device from a checked date.
$('#action').addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('.remind');
  if (!b) return;
  const key = dateKey(b.dataset.date ?? '');
  if (!key) return;
  const [y, m, d] = key.split('-').map(Number);
  if (!y) return;
  const pad = (n: number) => String(n).padStart(2, '0');
  const day = `${y}${pad(m)}${pad(d)}`;
  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//EasyRead//EN',
    'BEGIN:VEVENT',
    `UID:${crypto.randomUUID()}@easyread`,
    `DTSTART;VALUE=DATE:${day}`,
    `SUMMARY:${(b.dataset.what ?? 'Letter').replace(/[,;\\]/g, ' ')}`,
    'BEGIN:VALARM',
    'TRIGGER:-P2D',
    'ACTION:DISPLAY',
    'DESCRIPTION:Letter reminder',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' }));
  a.download = 'letter-reminder.ics';
  a.click();
});

// Dialogs.
$('#settings').addEventListener('click', () => $<HTMLDialogElement>('#settings-dlg').showModal());
for (const id of ['#privacy', '#assure']) $(id).addEventListener('click', () => $<HTMLDialogElement>('#privacy-dlg').showModal());
document.querySelectorAll<HTMLDialogElement>('dialog').forEach((d) => {
  d.addEventListener('click', (e) => {
    if (e.target === d || (e.target as HTMLElement).closest('[data-close]')) d.close();
  });
});

// Settings, remembered on this device only.
const settings = { bg: 'white', size: '18', rate: '1' };
try {
  Object.assign(settings, JSON.parse(localStorage.getItem('easyread-settings') ?? '{}'));
} catch {
  /* storage may be blocked */
}
function applySettings() {
  document.body.dataset.bg = settings.bg;
  document.documentElement.style.setProperty('--size', `${settings.size}px`);
  for (const [name, value] of Object.entries(settings)) {
    const input = document.querySelector<HTMLInputElement>(`input[name="${name}"][value="${value}"]`);
    if (input) input.checked = true;
  }
}
$('#settings-dlg').addEventListener('change', (e) => {
  const input = e.target as HTMLInputElement;
  (settings as Record<string, string>)[input.name] = input.value;
  try {
    localStorage.setItem('easyread-settings', JSON.stringify(settings));
  } catch {
    /* ignore */
  }
  applySettings();
});
applySettings();
const pictureLib = loadPictureLibrary();

// Dev only: run a synthetic letter as a fake photo. In the console:
//   await __testPhoto('council-tax', 'phone')   // styles: clean | phone | blurry
if (import.meta.env.DEV) {
  Object.assign(window, {
    __testPhoto: async (sampleId: string, style: 'clean' | 'phone' | 'blurry') => {
      const { makeLetterPhoto } = await import('./dev/fakePhoto');
      const s = SAMPLES.find((x) => x.id === sampleId);
      if (!s) throw new Error(`No sample ${sampleId}`);
      const file = await makeLetterPhoto(s.text, style);
      run({ photo: file });
      return `${file.name} ${Math.round(file.size / 1024)} KB`;
    },
    __lastResult: () => result,
    __axe: async () => (await import('./dev/axe')).runAxe(),
  });
}
