// Photo sharpness check. Plain image maths, no AI.
// Variance of the Laplacian: sharp text has strong edges, so a high variance.
// Calibrated on synthetic photos (Nov 13): blurry ~109, phone-style 435-600, clean 1600+.
// Recalibrate on real phone photos before the demo.

export const MIN_SHARPNESS = 250;

export async function sharpness(file: File): Promise<number> {
  const bmp = await createImageBitmap(file);
  const W = 900;
  const H = Math.round((bmp.height / bmp.width) * W);
  const c = new OffscreenCanvas(W, H);
  const ctx = c.getContext('2d')!;
  ctx.drawImage(bmp, 0, 0, W, H);
  const { data } = ctx.getImageData(0, 0, W, H);
  const g = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) g[i] = 0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2];
  let sum = 0;
  let sumSq = 0;
  let n = 0;
  for (let y = 1; y < H - 1; y++) {
    for (let x = 1; x < W - 1; x++) {
      const i = y * W + x;
      const lap = g[i - W] + g[i + W] + g[i - 1] + g[i + 1] - 4 * g[i];
      sum += lap;
      sumSq += lap * lap;
      n++;
    }
  }
  const mean = sum / n;
  return sumSq / n - mean * mean;
}
