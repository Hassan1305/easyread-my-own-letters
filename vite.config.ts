import { defineConfig, type Plugin } from 'vite';
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

// Dev only: lets the picture review page (dev/pictures.html) save generated pictures
// and review decisions into public/pictures/v1. Never part of the built app.
const PICTURE_DIR = resolve(__dirname, 'public/pictures/v1');
const MANIFEST = resolve(PICTURE_DIR, 'manifest.json');
// Full-size originals stay out of git and out of the built app.
const ORIGINAL_DIR = resolve(__dirname, 'assets-src/pictures/v1');

type Entry = { id: string; file: string; model: string; reviewed: boolean; approved: boolean; createdAt: string };

function readManifest(): Record<string, Entry> {
  return existsSync(MANIFEST) ? JSON.parse(readFileSync(MANIFEST, 'utf8')) : {};
}

function writeManifest(m: Record<string, Entry>) {
  const sorted = Object.fromEntries(Object.entries(m).sort(([a], [b]) => a.localeCompare(b)));
  writeFileSync(MANIFEST, JSON.stringify(sorted, null, 2) + '\n');
}

function pictureSaver(): Plugin {
  return {
    name: 'easyread-picture-saver',
    apply: 'serve',
    configureServer(server) {
      // Serve pictures straight from disk: Vite only knows public files that existed at start.
      server.middlewares.use((req, res, next) => {
        const m = req.method === 'GET' && req.url?.match(/^\/pictures\/v1\/((?:small\/)?[a-z0-9-]+\.(png|jpg|json))(\?.*)?$/);
        if (!m) return next();
        const path = resolve(PICTURE_DIR, m[1]);
        if (!existsSync(path)) return next();
        res.setHeader('content-type', m[2] === 'json' ? 'application/json' : m[2] === 'png' ? 'image/png' : 'image/jpeg');
        res.setHeader('cache-control', 'no-store');
        res.end(readFileSync(path));
      });
      server.middlewares.use(async (req, res, next) => {
        if (req.method !== 'POST' || !req.url?.startsWith('/__pictures/')) return next();
        let body = '';
        for await (const chunk of req) body += chunk;
        try {
          const data = JSON.parse(body) as { id: string; base64?: string; smallBase64?: string; mimeType?: string; model?: string; approved?: boolean };
          if (!/^[a-z0-9-]+$/.test(data.id)) throw new Error('bad id');
          mkdirSync(PICTURE_DIR, { recursive: true });
          const m = readManifest();
          if (req.url === '/__pictures/save' && data.base64 && data.smallBase64) {
            const file = `${data.id}.jpg`;
            mkdirSync(ORIGINAL_DIR, { recursive: true });
            mkdirSync(resolve(PICTURE_DIR, 'small'), { recursive: true });
            const ext = data.mimeType === 'image/png' ? 'png' : 'jpg';
            writeFileSync(resolve(ORIGINAL_DIR, `${data.id}.${ext}`), Buffer.from(data.base64, 'base64'));
            writeFileSync(resolve(PICTURE_DIR, 'small', file), Buffer.from(data.smallBase64, 'base64'));
            m[data.id] = { id: data.id, file, model: data.model ?? '', reviewed: false, approved: false, createdAt: new Date().toISOString() };
          } else if (req.url === '/__pictures/review' && m[data.id]) {
            m[data.id].reviewed = true;
            m[data.id].approved = Boolean(data.approved);
          } else throw new Error('unknown action');
          writeManifest(m);
          res.setHeader('content-type', 'application/json');
          res.end(JSON.stringify(m[data.id]));
        } catch (e) {
          res.statusCode = 400;
          res.end(String(e));
        }
      });
    },
  };
}

export default defineConfig({
  plugins: [pictureSaver()],
  server: {
    // Do not reload the page when a picture or the manifest is written.
    watch: { ignored: ['**/public/pictures/**', '**/test-photos/**'] },
  },
});
