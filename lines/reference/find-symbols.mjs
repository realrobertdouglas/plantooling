// "Click one, find them all." The customer clicks one example of a symbol, such
// as an outlet, and this finds every other copy on the page, including copies
// turned 90, 180 or 270 degrees.
//
// Reference code for lines/HANDOFF.md. Plain JavaScript with no dependencies, so
// it runs in Node, in a page or in a Web Worker. In the app, run it in a worker:
// a big page takes seconds.
//
// How it works. It cuts a square patch around the click (the template) and slides
// it over the page. At each spot it scores how alike the two patches are with
// normalized cross-correlation: 1 is the same picture, 0 is unrelated, and the
// score does not care how dark or faint the print is. Spots with too little ink to
// be the symbol are skipped before scoring, which saves most of the time. Each spot
// is scored against the template as clicked and turned three times, keeping the
// best. Last, only the best spot within `apart` pixels is kept.
//
// Measured on 2026-12-17 on one real plan, 2000 x 1511 px (private, not in this
// repo). The numbers are in "What we tested" in lines/HANDOFF.md.

/**
 * Turn canvas pixels (RGBA, as from getImageData) into one gray value per pixel.
 * See-through pixels count as white paper.
 * @param {Uint8ClampedArray|Uint8Array} rgba
 * @param {number} width
 * @param {number} height
 * @returns {Uint8ClampedArray} 0 = black, 255 = white
 */
export function toGray(rgba, width, height) {
  if (rgba.length !== width * height * 4) throw new Error(`Expected ${width * height * 4} RGBA values, got ${rgba.length}.`);
  const out = new Uint8ClampedArray(width * height);
  for (let i = 0, p = 0; i < out.length; i++, p += 4) {
    const a = rgba[p + 3] / 255;
    out[i] = (0.299 * rgba[p] + 0.587 * rgba[p + 1] + 0.114 * rgba[p + 2]) * a + 255 * (1 - a);
  }
  return out;
}

/**
 * Move a click to the middle of the nearby ink. People click a few pixels off,
 * and on the test plan a click 3 to 5 px off the middle of an outlet found as few
 * as 73 of 103 outlets, with up to 200 wrong finds. Centering first cut the wrong
 * finds across 32 such clicks from 450 to 3. It does not fix every click: see
 * "What we tested" in lines/HANDOFF.md.
 * @param {{gray: ArrayLike<number>, width: number, height: number}} page
 * @param {{x: number, y: number}} click
 * @param {object} [options]
 * @param {number} [options.radius=7]  use the same radius as findSymbols
 * @param {number} [options.ink=160]  gray values below this count as ink
 * @returns {{x: number, y: number}}
 */
export function centerOnInk(page, click, options = {}) {
  const { gray: g, width: W, height: H } = page;
  const R = Math.round(options.radius ?? 7), ink = options.ink ?? 160;
  let x = Math.round(click.x), y = Math.round(click.y);
  for (let step = 0; step < 6; step++) {
    let sw = 0, sx = 0, sy = 0;
    for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) {
      const px = x + i, py = y + j;
      if (px < 0 || py < 0 || px >= W || py >= H) continue;
      const v = g[py * W + px];
      if (v >= ink) continue;
      sw += ink - v; sx += (ink - v) * i; sy += (ink - v) * j;
    }
    if (!sw) break;
    const nx = x + Math.round(sx / sw), ny = y + Math.round(sy / sw);
    if (nx === x && ny === y) break;
    x = nx; y = ny;
  }
  return { x, y };
}

/**
 * Combine the finds from several clicks ("click one it missed"), keeping the best
 * find where two are closer than `apart`.
 * @param {{x: number, y: number, score: number}[][]} lists
 * @param {number} apart
 */
export function mergeMatches(lists, apart) {
  const all = lists.flat().sort((a, b) => b.score - a.score), kept = [];
  for (const m of all) if (!kept.some(k => Math.hypot(k.x - m.x, k.y - m.y) < apart)) kept.push(m);
  return kept;
}

/**
 * Find every copy of the symbol under the click.
 *
 * @param {{gray: ArrayLike<number>, width: number, height: number}} page
 *   one gray value per pixel, row by row, 0 = black, 255 = white
 * @param {{x: number, y: number}} click  the middle of one example, in page pixels
 * @param {object} [options]
 * @param {number} [options.radius=7]  half the template's width, in pixels. The
 *   template is (2 * radius + 1) pixels square and should just hold the symbol.
 *   The test plan used 7 for outlets, 9 for round lights and smoke detectors and
 *   12 for fans. In the app, work it out from the symbol's size on the page.
 * @param {number} [options.minScore=0.7]  how alike a spot must be, from 0 to 1.
 *   Lower finds more copies and more wrong ones.
 * @param {number} [options.apart]  two finds closer than this are one symbol.
 *   Defaults to about 1.7 x radius.
 * @param {number} [options.minInk=0.5]  skip spots with less than this share of
 *   the template's contrast. 0.5 was used in every test.
 * @param {boolean} [options.rotations=true]  also look for the symbol turned
 *   90, 180 and 270 degrees. On the test plan this took outlets from about half
 *   found to all of them.
 * @param {number} [options.limit=2000]  the most finds to return, best first.
 * @param {(share: number) => void} [options.onProgress]  called now and then with
 *   0 to 1, for a progress bar.
 * @returns {{matches: {x: number, y: number, score: number}[], tooMany: boolean,
 *   template: {x: number, y: number, radius: number}}}
 *   matches are best first. tooMany means there were more than `limit`, which
 *   usually means the click was not on a distinct symbol.
 */
export function findSymbols(page, click, options = {}) {
  const { gray: g, width: W, height: H } = page;
  const R = Math.round(options.radius ?? 7);
  const minScore = options.minScore ?? 0.7;
  const apart = options.apart ?? Math.max(4, Math.round(R * 1.7));
  const minInk = options.minInk ?? 0.5;
  const limit = options.limit ?? 2000;
  const onProgress = options.onProgress;
  if (!g || g.length !== W * H) throw new Error(`Expected ${W * H} pixels, got ${g ? g.length : 0}.`);
  if (!(R >= 1) || W < 2 * R + 1 || H < 2 * R + 1) throw new Error('The page is smaller than the symbol.');
  if (!Number.isFinite(click?.x) || !Number.isFinite(click?.y)) throw new Error('The click needs x and y.');

  const N = 2 * R + 1, n = N * N;
  // Keep the template inside the page when the click is near an edge.
  const cx = Math.min(W - R - 1, Math.max(R, Math.round(click.x)));
  const cy = Math.min(H - R - 1, Math.max(R, Math.round(click.y)));

  // The template, scaled to mean 0 and length 1, plus its turned copies.
  const t = new Float64Array(n);
  let mean = 0;
  for (let j = -R, k = 0; j <= R; j++) for (let i = -R; i <= R; i++, k++) { t[k] = g[(cy + j) * W + cx + i]; mean += t[k]; }
  mean /= n;
  let spread = 0;
  for (let k = 0; k < n; k++) { t[k] -= mean; spread += t[k] * t[k]; }
  spread = Math.sqrt(spread);
  if (spread < 1e-9) throw new Error('There is no symbol under the click: that spot is blank.');
  for (let k = 0; k < n; k++) t[k] /= spread;
  const templates = [t];
  if (options.rotations ?? true) {
    // Turn a quarter clockwise: new[row][col] = old[N - 1 - col][row].
    for (let r = 1; r < 4; r++) {
      const a = templates[r - 1], b = new Float64Array(n);
      for (let k = 0; k < n; k++) b[k] = a[(N - 1 - (k % N)) * N + Math.floor(k / N)];
      templates.push(b);
    }
  }
  const offsets = new Int32Array(n);
  for (let j = -R, k = 0; j <= R; j++) for (let i = -R; i <= R; i++, k++) offsets[k] = j * W + i;

  // Slide over the page. Window sums come from running column sums, so the
  // ink check costs the same however big the template is.
  const colSum = new Float64Array(W), colSq = new Float64Array(W);
  for (let y = 0; y < N; y++) for (let x = 0; x < W; x++) { const v = g[y * W + x]; colSum[x] += v; colSq[x] += v * v; }
  const hx = [], hy = [], hs = [];
  const gate = minInk * spread;
  for (let y = R; y < H - R; y++) {
    if (y > R) {
      const out = (y - R - 1) * W, inn = (y + R) * W;
      for (let x = 0; x < W; x++) { const a = g[out + x], b = g[inn + x]; colSum[x] += b - a; colSq[x] += b * b - a * a; }
    }
    let sum = 0, sq = 0;
    for (let x = 0; x < N; x++) { sum += colSum[x]; sq += colSq[x]; }
    for (let x = R; x < W - R; x++) {
      if (x > R) { sum += colSum[x + R] - colSum[x - R - 1]; sq += colSq[x + R] - colSq[x - R - 1]; }
      const d = Math.sqrt(Math.max(sq - sum * sum / n, 0));
      if (d <= gate) continue;
      const base = y * W + x;
      let best = -Infinity;
      for (const T of templates) {
        let z = 0;
        for (let k = 0; k < n; k++) z += T[k] * g[base + offsets[k]];
        if (z > best) best = z;
      }
      const score = best / d;
      if (score > minScore) { hx.push(x); hy.push(y); hs.push(score); }
    }
    if (onProgress && (y - R) % 64 === 0) onProgress((y - R) / (H - 2 * R));
  }

  // Keep the best spot of each cluster, best first.
  const order = Array.from(hs.keys()).sort((a, b) => hs[b] - hs[a]);
  const cols = Math.ceil(W / apart) + 2, grid = new Map(), matches = [];
  let tooMany = false;
  for (const i of order) {
    const x = hx[i], y = hy[i], gx = Math.floor(x / apart) + 1, gy = Math.floor(y / apart) + 1;
    let clash = false;
    for (let dy = -1; dy <= 1 && !clash; dy++) for (let dx = -1; dx <= 1 && !clash; dx++) {
      for (const m of grid.get((gy + dy) * cols + gx + dx) || []) if (Math.hypot(m.x - x, m.y - y) < apart) { clash = true; break; }
    }
    if (clash) continue;
    if (matches.length === limit) { tooMany = true; break; }
    const m = { x, y, score: Math.round(hs[i] * 1000) / 1000 };
    matches.push(m);
    const key = gy * cols + gx;
    if (grid.has(key)) grid.get(key).push(m); else grid.set(key, [m]);
  }
  if (onProgress) onProgress(1);
  return { matches, tooMany, template: { x: cx, y: cy, radius: R } };
}
