// Dev tool: make the picture library with Nano Banana through Firebase AI Logic,
// then let a person approve or reject each picture. Only fixed, non-personal scenes
// from the vocabulary are ever sent. Open http://localhost:5173/dev/pictures.html
import { getGenerativeModel, ResponseModality } from 'firebase/ai';
import { ai } from '../firebase';
import { picturePrompt, VOCAB, type PicturePhrase } from '../pictures/vocab';

const MODEL = 'gemini-nano-banana-2.1';

type Entry = { id: string; file: string; reviewed: boolean; approved: boolean; createdAt: string };
let manifest: Record<string, Entry> = {};

const $ = (s: string) => document.querySelector<HTMLElement>(s)!;
const status = (s: string) => ($('#status').textContent = s);

const model = getGenerativeModel(ai, {
  model: MODEL,
  generationConfig: { responseModalities: [ResponseModality.IMAGE] },
});

async function loadManifest() {
  try {
    const r = await fetch(`/pictures/v1/manifest.json?t=${Date.now()}`);
    manifest = r.ok ? await r.json() : {};
  } catch {
    manifest = {};
  }
}

function card(p: PicturePhrase): string {
  const e = manifest[p.id];
  const cls = e?.reviewed ? (e.approved ? 'approved' : 'rejected') : '';
  const state = !e ? 'Not made yet' : !e.reviewed ? 'Needs review' : e.approved ? 'Approved ✓' : 'Rejected ✗';
  return `<div class="card ${cls}" data-id="${p.id}">
    <div class="img">${e ? `<img src="/pictures/v1/small/${e.file}?t=${encodeURIComponent(e.createdAt)}" alt="${p.label}">` : 'No picture'}</div>
    <div class="label">${p.label}</div>
    <div class="scene">${p.scene}</div>
    <div class="state">${state}</div>
    <div class="row">
      <button data-act="gen">${e ? 'Make again' : 'Make'}</button>
      ${e ? `<button data-act="yes">Approve</button><button data-act="no">Reject</button>` : ''}
    </div>
  </div>`;
}

function render() {
  $('#grid').innerHTML = VOCAB.map(card).join('');
  const made = Object.keys(manifest).length;
  const approved = Object.values(manifest).filter((e) => e.approved).length;
  status(`${made} of ${VOCAB.length} made · ${approved} approved`);
}

/** 320px JPEG for the app, made in the browser so no image tools are needed. */
async function shrink(base64: string, mimeType: string): Promise<string> {
  const blob = await (await fetch(`data:${mimeType};base64,${base64}`)).blob();
  const bmp = await createImageBitmap(blob);
  const c = new OffscreenCanvas(320, 320);
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, 320, 320);
  ctx.drawImage(bmp, 0, 0, 320, 320);
  const small = await c.convertToBlob({ type: 'image/jpeg', quality: 0.82 });
  const bytes = new Uint8Array(await small.arrayBuffer());
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

async function generate(p: PicturePhrase): Promise<void> {
  const res = await model.generateContent(picturePrompt(p.scene));
  const part = res.response.inlineDataParts()?.[0];
  if (!part) throw new Error(`No picture came back for ${p.id}`);
  const r = await fetch('/__pictures/save', {
    method: 'POST',
    body: JSON.stringify({
      id: p.id,
      base64: part.inlineData.data,
      smallBase64: await shrink(part.inlineData.data, part.inlineData.mimeType),
      mimeType: part.inlineData.mimeType,
      model: MODEL,
    }),
  });
  if (!r.ok) throw new Error(await r.text());
  manifest[p.id] = await r.json();
}

async function generateMany(list: PicturePhrase[]) {
  const buttons = document.querySelectorAll<HTMLButtonElement>('button');
  buttons.forEach((b) => (b.disabled = true));
  let done = 0;
  const failed: string[] = [];
  // Two at a time keeps us well inside the per-minute limits.
  const queue = [...list];
  const worker = async () => {
    for (let p = queue.shift(); p; p = queue.shift()) {
      status(`Making ${done + 1} of ${list.length}: ${p.label}`);
      try {
        await generate(p);
      } catch (e) {
        console.error(e);
        failed.push(p.id);
      }
      done++;
      render();
    }
  };
  await Promise.all([worker(), worker()]);
  render();
  if (failed.length) status(`${$('#status').textContent} · failed: ${failed.join(', ')}`);
  document.querySelectorAll<HTMLButtonElement>('button').forEach((b) => (b.disabled = false));
}

$('#gen-missing').addEventListener('click', () => generateMany(VOCAB.filter((p) => !manifest[p.id])));
$('#gen-first').addEventListener('click', () => generateMany(VOCAB.filter((p) => !manifest[p.id]).slice(0, 6)));

$('#grid').addEventListener('click', async (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
  const id = b?.closest<HTMLElement>('.card')?.dataset.id;
  const p = VOCAB.find((x) => x.id === id);
  if (!b || !p) return;
  if (b.dataset.act === 'gen') return generateMany([p]);
  const r = await fetch('/__pictures/review', { method: 'POST', body: JSON.stringify({ id: p.id, approved: b.dataset.act === 'yes' }) });
  if (r.ok) manifest[p.id] = await r.json();
  render();
});

Object.assign(window, { __generate: (id: string) => generateMany(VOCAB.filter((p) => p.id === id)) });

await loadManifest();
render();
