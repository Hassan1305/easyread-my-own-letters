import './style.css';
import { checkValues, dateKey, disputedValues, findDates, findMissed, lintLine, moneyKey, restoreValues, type Fix, type ValueCheck } from './checks';
import { MIN_SHARPNESS, sharpness } from './photoQuality';
import { firebaseConfigured, type Where } from './firebase';
import { makeEasyRead, prepareDevice, readValues, transcribe, type Category, type EasyLine, type RunResult } from './pipeline';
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

const $ = <T extends HTMLElement>(sel: string) => document.querySelector<T>(sel)!;

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

$('#app').innerHTML = `
<header class="top">
  <h1>EasyRead <span>My Own Letters</span></h1>
  <span id="chip" class="chip">Not started</span>
</header>

${firebaseConfigured ? '' : `<p class="banner">Firebase is not set up yet. On-device may still work. Cloud will not. Copy <code>.env.example</code> to <code>.env</code>.</p>`}

<section class="card input">
  <h2>1. Your letter</h2>
  <div class="row">
    <label class="btn">📷 Photo of a letter
      <input id="photo" type="file" accept="image/jpeg,image/png" capture="environment" hidden>
    </label>
    <select id="sample" aria-label="Use a sample letter">
      <option value="">Or use a sample letter</option>
      ${SAMPLES.map((s) => `<option value="${s.id}">${esc(s.title)}</option>`).join('')}
    </select>
  </div>
  <img id="preview" alt="Your letter" hidden>
  <textarea id="text" rows="8" placeholder="Or paste the letter text here"></textarea>
  <label class="consent"><input id="cloud" type="checkbox"> Use Google cloud if this computer cannot do it. This sends the letter to Google.</label>
  <button id="go" class="btn primary">Make it Easy Read</button>
  <p id="status" class="status" role="status" aria-live="polite"></p>
</section>

<section id="out" hidden>
  <section class="card action" id="action"></section>
  <section class="card">
    <div class="row between">
      <h2>2. Easy Read</h2>
      <div class="row">
        <button id="speak" class="btn">🔊 Read aloud</button>
        <button id="share" class="btn">Ask someone I trust</button>
        <button id="toggle" class="btn">Show original</button>
      </div>
    </div>
    <div class="split">
      <ol id="lines" class="lines"></ol>
      <pre id="original" class="original" hidden></pre>
    </div>
  </section>
  <section class="card dev">
    <h2>Developer checks</h2>
    <div id="dev"></div>
  </section>
</section>

<section class="card settings">
  <h2>Settings</h2>
  <div class="row">
    <label>Background
      <select id="bg"><option value="white">White</option><option value="yellow">Yellow</option></select>
    </label>
    <label>Text size
      <select id="size"><option value="18">Normal</option><option value="22">Big</option><option value="26">Bigger</option></select>
    </label>
    <label>Reading speed
      <select id="rate"><option value="0.8">Slow</option><option value="1" selected>Normal</option></select>
    </label>
  </div>
</section>

<footer>This helps you understand. It is not advice.</footer>
`;

let photo: File | null = null;
let result: RunResult | null = null;

const status = (s: string) => ($('#status').textContent = s);
const chip = (where: Where | 'error', label: string) => {
  const el = $('#chip');
  el.textContent = label;
  el.className = `chip ${where}`;
};

$<HTMLSelectElement>('#sample').addEventListener('change', (e) => {
  const s = SAMPLES.find((x) => x.id === (e.target as HTMLSelectElement).value);
  if (!s) return;
  photo = null;
  $('#preview').hidden = true;
  $<HTMLTextAreaElement>('#text').value = s.text;
});

$<HTMLInputElement>('#photo').addEventListener('change', (e) => {
  const file = (e.target as HTMLInputElement).files?.[0];
  if (!file) return;
  photo = file;
  const img = $<HTMLImageElement>('#preview');
  img.src = URL.createObjectURL(file);
  img.hidden = false;
  $<HTMLTextAreaElement>('#text').value = '';
});

// Dev only: load a synthetic letter as a fake photo. Usage in the console:
//   await __testPhoto('council-tax', 'phone')   // styles: clean | phone | blurry
if (import.meta.env.DEV) {
  Object.assign(window, {
    __testPhoto: async (sampleId: string, style: 'clean' | 'phone' | 'blurry') => {
      const { makeLetterPhoto } = await import('./dev/fakePhoto');
      const s = SAMPLES.find((x) => x.id === sampleId);
      if (!s) throw new Error(`No sample ${sampleId}`);
      photo = await makeLetterPhoto(s.text, style);
      const img = $<HTMLImageElement>('#preview');
      img.src = URL.createObjectURL(photo);
      img.hidden = false;
      $<HTMLTextAreaElement>('#text').value = '';
      return `${photo.name} ${Math.round(photo.size / 1024)} KB`;
    },
    __lastResult: () => result,
  });
}

$('#go').addEventListener('click', async () => {
  const btn = $<HTMLButtonElement>('#go');
  const where: Where = $<HTMLInputElement>('#cloud').checked ? 'cloud' : 'device';
  btn.disabled = true;
  const t0 = performance.now();
  try {
    if (where === 'device') {
      status('Getting the private model ready on this computer');
      await prepareDevice((p) => status(`Downloading the private model ${Math.round(p * 100)}%`));
    }
    let text = $<HTMLTextAreaElement>('#text').value.trim();
    disputed = [];
    if (photo) {
      const sharp = await sharpness(photo);
      console.info(`[easyread] photo sharpness ${sharp.toFixed(0)} (min ${MIN_SHARPNESS})`);
      if (sharp < MIN_SHARPNESS) {
        chip('error', 'Photo not clear');
        status('This photo is not clear enough. Put the letter flat in good light and take it again.');
        return;
      }
      status('Reading your photo');
      // Two separate reads: the full text, and only the dates and money. Then compare.
      const [t, values] = await Promise.all([transcribe(photo, where), readValues(photo, where)]);
      text = t;
      disputed = disputedValues(text, values);
      $<HTMLTextAreaElement>('#text').value = text;
    }
    if (!text) throw new Error('Add a photo, a sample or some letter text first.');
    result = await makeEasyRead(text, where, status);
    chip(where, where === 'device' ? '🔒 Private: on this computer' : '☁️ Cloud: you said yes');
    render(result);
    status(`Done in ${((performance.now() - t0) / 1000).toFixed(1)} seconds`);
  } catch (err) {
    console.error(err);
    chip('error', 'Could not run');
    const msg = err instanceof Error ? err.message : String(err);
    status(
      where === 'device'
        ? `The private model is not working on this computer. ${msg} See the README for the Chrome set up.`
        : `Something went wrong. ${msg}`,
    );
  } finally {
    btn.disabled = false;
  }
});

/** Values from the photo that two separate reads did not agree on. */
let disputed: string[] = [];

const isDisputed = (value: string) => {
  const k = dateKey(value) ?? moneyKey(value);
  return disputed.some((d) => (dateKey(d) ?? moneyKey(d)) === k);
};

function badge(checks: ValueCheck[]): string {
  const bad = checks.some((c) => !c.ok || isDisputed(c.value));
  return bad ? `<span class="badge bad">Check this with someone</span>` : '';
}

function render(r: RunResult) {
  const { facts, sourceText } = r;

  // Put the letter's own wording back for values the model only re-formatted.
  const fixes: Fix[] = [];
  const restore = (s: string) => {
    const out = restoreValues(sourceText, s ?? '');
    fixes.push(...out.fixes);
    return out.text;
  };
  const lines = r.lines.map((l) => ({ ...l, text: restore(l.text) }));
  r.lines = lines;
  for (const a of facts.actions ?? []) {
    a.by = restore(a.by);
    a.amount = restore(a.amount);
    // "by" is only a deadline when it holds a real date.
    if (a.by && findDates(a.by).length === 0) {
      a.what = `${a.what}. ${a.by}`;
      a.by = '';
    }
  }

  // Action card. Only values copied exactly from the letter count as checked.
  const actions = facts.actions?.length ? facts.actions : [];
  $('#action').innerHTML = `
    <h2>What to do and by when</h2>
    ${
      actions.length
        ? `<ul>${actions
            .map((a) => {
              const checks = checkValues(sourceText, `${a.by} ${a.amount}`);
              return `<li>
                <strong>${esc(a.what)}</strong>
                ${a.by ? `<div>📅 By <mark>${esc(a.by)}</mark></div>` : ''}
                ${a.amount ? `<div>💷 <mark>${esc(a.amount)}</mark></div>` : ''}
                ${badge(checks)}
              </li>`;
            })
            .join('')}</ul>`
        : `<p>I am not sure what to do. Ask someone you trust.</p>`
    }
    ${facts.contacts?.length ? `<p>📞 ${facts.contacts.map(esc).join('<br>')}</p>` : ''}
    ${
      ['bank', 'energy', 'council', 'benefits', 'water'].includes(facts.senderType)
        ? `<p class="note">If a letter asks for money or passwords, check with someone you trust.</p>`
        : ''
    }`;

  $('#lines').innerHTML = lines
    .map((l: EasyLine, i) => {
      const checks = checkValues(sourceText, l.text);
      return `<li data-i="${i}" tabindex="0">
        <span class="pic" aria-hidden="true">${PICTURES[l.category] ?? PICTURES.other}</span>
        <span class="txt">${esc(l.text)}</span>
        ${badge(checks)}
      </li>`;
    })
    .join('');
  $('#original').textContent = sourceText;

  // Developer checks: lint, exact-match, missed values.
  const allText = [...lines.map((l) => l.text), ...actions.map((a) => `${a.by} ${a.amount}`)].join('\n');
  const missed = findMissed(sourceText, allText);
  const lint = lines.flatMap((l) => lintLine(l.text).map((i) => `“${l.text}” ${i.detail}`));
  const bad = lines.flatMap((l) => checkValues(sourceText, l.text).filter((c) => !c.ok).map((c) => c.value));
  $('#dev').innerHTML = `
    <p>Ran on: <b>${esc(r.inferenceSource)}</b> · ${(r.ms / 1000).toFixed(1)}s · ${lines.length} lines</p>
    <p>Values not in the letter: ${bad.length ? bad.map(esc).join(', ') : 'none ✅'}</p>
    <p>Photo reads disagree on: ${disputed.length ? disputed.map(esc).join(', ') : photo ? 'none ✅' : 'n/a (no photo)'}</p>
    <p>Re-formatted values put back: ${fixes.length ? fixes.map((f) => `${esc(f.from)} → ${esc(f.to)}`).join(', ') : 'none'}</p>
    <p>Things I might have missed: ${missed.length ? missed.map(esc).join(', ') : 'none ✅'}</p>
    <p>Style issues: ${lint.length ? `<br>${lint.map(esc).join('<br>')}` : 'none ✅'}</p>
    ${facts.unsure?.length ? `<p>Model unsure: ${facts.unsure.map(esc).join(', ')}</p>` : ''}`;

  $('#out').hidden = false;
}

// Tap a line to show where it came from in the original.
$('#lines').addEventListener('click', (e) => {
  const li = (e.target as HTMLElement).closest('li');
  if (!li || !result) return;
  const line = result.lines[Number(li.dataset.i)];
  const orig = $('#original');
  orig.hidden = false;
  $('#toggle').textContent = 'Hide original';
  const src = line.source?.trim();
  const at = src ? result.sourceText.indexOf(src) : -1;
  orig.innerHTML =
    at >= 0
      ? esc(result.sourceText.slice(0, at)) + `<mark>${esc(src)}</mark>` + esc(result.sourceText.slice(at + src.length))
      : esc(result.sourceText);
  orig.querySelector('mark')?.scrollIntoView({ block: 'center', behavior: 'smooth' });
});

$('#toggle').addEventListener('click', () => {
  const orig = $('#original');
  orig.hidden = !orig.hidden;
  $('#toggle').textContent = orig.hidden ? 'Show original' : 'Hide original';
});

// Read aloud with the browser's own on-device voice, so letter text stays private.
$('#speak').addEventListener('click', () => {
  if (!result) return;
  speechSynthesis.cancel();
  const rate = Number($<HTMLSelectElement>('#rate').value);
  const items = [...document.querySelectorAll<HTMLLIElement>('#lines li')];
  result.lines.forEach((l, i) => {
    const u = new SpeechSynthesisUtterance(l.text);
    u.rate = rate;
    u.onstart = () => items.forEach((li, j) => li.classList.toggle('speaking', j === i));
    u.onend = () => items[i]?.classList.remove('speaking');
    speechSynthesis.speak(u);
  });
});

// Share only what the user chooses: the action card text.
$('#share').addEventListener('click', async () => {
  if (!result) return;
  const text = result.facts.actions.map((a) => [a.what, a.by && `By ${a.by}`, a.amount].filter(Boolean).join('. ')).join('\n');
  const body = `Can you help me with this letter?\n${text || result.lines.map((l) => l.text).join('\n')}`;
  if (navigator.share) await navigator.share({ text: body }).catch(() => {});
  else {
    await navigator.clipboard.writeText(body);
    status('Copied. You can paste it in a message.');
  }
});

const applySettings = () => {
  document.body.dataset.bg = $<HTMLSelectElement>('#bg').value;
  document.documentElement.style.setProperty('--size', `${$<HTMLSelectElement>('#size').value}px`);
};
$('#bg').addEventListener('change', applySettings);
$('#size').addEventListener('change', applySettings);
applySettings();
