// Loads the reviewed picture library. Only pictures a person approved are shown.
import type { Category } from '../pipeline';
import { matchPicture } from './vocab';

type Entry = { id: string; file: string; reviewed: boolean; approved: boolean };

const BASE = '/pictures/v1/';
let approved = new Map<string, string>();

/** Fetch the manifest once at start. Works offline after the first load (served as a static file). */
export async function loadPictureLibrary(): Promise<void> {
  try {
    const r = await fetch(`${BASE}manifest.json`);
    if (!r.ok) return;
    const m = (await r.json()) as Record<string, Entry>;
    approved = new Map(
      Object.values(m)
        .filter((e) => e.reviewed && e.approved)
        .map((e) => [e.id, `${BASE}small/${e.file}`]),
    );
  } catch {
    /* no library: the app falls back to emoji */
  }
}

/** URL of the approved picture for a line, or null to use the emoji. */
export function pictureFor(text: string, category: Category): string | null {
  return approved.get(matchPicture(text, category)) ?? null;
}
