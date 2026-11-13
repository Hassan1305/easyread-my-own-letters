// Dev only: renders a synthetic letter as a fake photo, so we can test photo input
// without printing anything. Styles mimic real capture problems.

export type PhotoStyle = 'clean' | 'phone' | 'blurry';

function wrap(ctx: CanvasRenderingContext2D, text: string, width: number): string[] {
  const out: string[] = [];
  for (const para of text.split('\n')) {
    if (!para.trim()) {
      out.push('');
      continue;
    }
    let line = '';
    for (const word of para.split(' ')) {
      const test = line ? `${line} ${word}` : word;
      if (ctx.measureText(test).width > width && line) {
        out.push(line);
        line = word;
      } else line = test;
    }
    out.push(line);
  }
  return out;
}

function renderPaper(text: string): HTMLCanvasElement {
  const W = 1240;
  const H = 1754; // A4 at 150 dpi
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#1a1a1a';
  ctx.font = '26px "Times New Roman", Times, serif';
  const lines = wrap(ctx, text, W - 240);
  let y = 150;
  lines.forEach((l, i) => {
    // First line as a letterhead.
    ctx.font = i === 0 ? 'bold 34px Arial, sans-serif' : '26px "Times New Roman", Times, serif';
    ctx.fillText(l, 120, y);
    y += i === 0 ? 52 : 38;
  });
  return c;
}

export async function makeLetterPhoto(text: string, style: PhotoStyle): Promise<File> {
  const paper = renderPaper(text);
  if (style === 'clean') {
    const blob = await new Promise<Blob>((r) => paper.toBlob((b) => r(b!), 'image/png'));
    return new File([blob], 'letter-clean.png', { type: 'image/png' });
  }

  // Phone-like: paper on a table, tilted, uneven light, a little soft, JPEG.
  const W = 1200;
  const H = 1600;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#6b5a48';
  ctx.fillRect(0, 0, W, H);
  ctx.save();
  ctx.translate(W / 2, H / 2);
  ctx.rotate((style === 'phone' ? 3.5 : -5) * (Math.PI / 180));
  ctx.filter = style === 'blurry' ? 'blur(3px)' : 'blur(0.7px)';
  const scale = 0.82;
  ctx.drawImage(paper, (-paper.width * scale) / 2, (-paper.height * scale) / 2, paper.width * scale, paper.height * scale);
  ctx.restore();
  ctx.filter = 'none';

  // Uneven lighting and a shadow from the phone.
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, 'rgba(255,240,210,0.10)');
  g.addColorStop(0.6, 'rgba(0,0,0,0.05)');
  g.addColorStop(1, 'rgba(0,0,0,0.30)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  // Sensor noise.
  const img = ctx.getImageData(0, 0, W, H);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (Math.random() - 0.5) * 18;
    img.data[i] += n;
    img.data[i + 1] += n;
    img.data[i + 2] += n;
  }
  ctx.putImageData(img, 0, 0);

  const blob = await new Promise<Blob>((r) => c.toBlob((b) => r(b!), 'image/jpeg', 0.72));
  return new File([blob], `letter-${style}.jpg`, { type: 'image/jpeg' });
}
