// Draws a checked "run the lines" answer over the plan, as SVG.
//
// Reference code for lines/HANDOFF.md. It copies the look of the hand-made draft
// the owner liked:
//   - each circuit is a colored line through its fixtures, in the order the AI
//     gave (the order the cable runs), with gentle curves and a dot on each one;
//   - an arrow shows where the line leaves for the panel (the "home run"), with
//     the circuit's number in a tag at the arrow's end;
//   - switch legs are thin dashed lines from each switch to what it controls.
// Each circuit is a <g class="c TYPE" data-n="N">, and its tag a
// <g class="tag TYPE" data-n="N">, so the page can hide a type or pick one circuit.
// The page CSS for that is in lines/HANDOFF.md, "The drawing".
//
// Only draw an answer that passed checkCircuits (check-circuits.mjs).

export const COLORS = {
  outlets: '#1f5fd6', bath: '#00857a', lights: '#d9660a',
  appliance: '#8a35c9', outdoor: '#2e7d32', smoke: '#d11f3a',
};

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const r1 = v => Math.round(v * 10) / 10;
const pt = p => `${r1(p[0])} ${r1(p[1])}`;

// A curve from a to b that bows a little toward the middle of its circuit, so
// lines that share a wall don't sit on top of each other.
function arc(a, b, middle) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  let nx = -dy / l, ny = dx / l;
  if ((middle[0] - m[0]) * nx + (middle[1] - m[1]) * ny < 0) { nx = -nx; ny = -ny; }
  const h = Math.min(l * 0.16, 34) * 2;
  return `M${pt(a)}Q${pt([m[0] + nx * h, m[1] + ny * h])} ${pt(b)}`;
}

/**
 * @param {{width: number, height: number}} size  the plan image's size in pixels
 * @param {{id: string, kind: string, x: number, y: number}[]} fixtures
 * @param {{circuits: {name: string, type: string, amps: number, volts: number, ids: string[]}[],
 *          switches: {id: string, controls: string[]}[]}} answer
 * @param {object} [options]
 * @param {{x: number, y: number}} [options.panel]  where the panel is, if known.
 *   Each home run then leaves from the end of its circuit nearest the panel and
 *   points at it. Without it, the arrows point away from each circuit's middle.
 * @param {string} [options.imageHref]  the plan image (a data: or blob: URL), drawn faded underneath
 * @returns {string} an <svg> element as text
 */
export function drawCircuits(size, fixtures, answer, options = {}) {
  const { width: W, height: H } = size;
  const { panel = null, imageHref = null } = options;
  const byId = new Map(fixtures.map(f => [f.id, f]));
  const circuitOf = new Map();
  answer.circuits.forEach((c, i) => c.ids.forEach(id => circuitOf.set(id, i)));

  // Switch legs go in the group of the circuit that feeds what they control.
  const legs = answer.circuits.map(() => '');
  for (const s of answer.switches || []) {
    const sw = byId.get(s.id);
    if (!sw) continue;
    for (const id of s.controls || []) {
      const t = byId.get(id), i = circuitOf.get(id);
      if (!t || i === undefined) continue;
      legs[i] += `<path class="leg" d="M${pt([sw.x, sw.y])}L${pt([t.x, t.y])}" fill="none" stroke-width="1.6" stroke-dasharray="6 5"/>`
        + `<rect class="switch" x="${r1(sw.x - 4)}" y="${r1(sw.y - 4)}" width="8" height="8"/>`;
    }
  }

  const tagsAt = [];
  let lines = '', tags = '';
  answer.circuits.forEach((c, i) => {
    const n = i + 1, color = COLORS[c.type] || '#555555';
    let pts = c.ids.map(id => byId.get(id)).filter(Boolean).map(f => [f.x, f.y]);
    if (!pts.length) return;
    const near = p => Math.hypot(p[0] - panel.x, p[1] - panel.y);
    if (panel && pts.length > 1 && near(pts[pts.length - 1]) < near(pts[0])) pts = pts.slice().reverse();
    const middle = [pts.reduce((t, p) => t + p[0], 0) / pts.length, pts.reduce((t, p) => t + p[1], 0) / pts.length];
    const start = pts[0];
    let angle = panel ? Math.atan2(panel.y - start[1], panel.x - start[0])
      : (Math.hypot(start[0] - middle[0], start[1] - middle[1]) > 1 ? Math.atan2(start[1] - middle[1], start[0] - middle[0]) : -Math.PI / 2);
    // Turn the tag a little at a time until it is clear of the tags already placed.
    let tag = null;
    for (const turn of [0, 25, -25, 50, -50, 75, -75, 100, -100, 125, -125, 150, -150, 180]) {
      const a = angle + turn * Math.PI / 180;
      const t = [Math.min(W - 13, Math.max(13, start[0] + Math.cos(a) * 52)), Math.min(H - 13, Math.max(13, start[1] + Math.sin(a) * 52))];
      if (!tagsAt.some(o => Math.hypot(o[0] - t[0], o[1] - t[1]) < 26)) { angle = a; tag = t; break; }
    }
    if (!tag) tag = [Math.min(W - 13, Math.max(13, start[0] + Math.cos(angle) * 52)), Math.min(H - 13, Math.max(13, start[1] + Math.sin(angle) * 52))];
    tagsAt.push(tag);
    const u = [Math.cos(angle), Math.sin(angle)], w = [-u[1], u[0]], e = [start[0] + u[0] * 34, start[1] + u[1] * 34];
    const tip = [[e[0] + u[0] * 8, e[1] + u[1] * 8], [e[0] + w[0] * 5, e[1] + w[1] * 5], [e[0] - w[0] * 5, e[1] - w[1] * 5]].map(p => p.map(r1).join(',')).join(' ');
    const title = `<title>Circuit ${n}: ${esc(c.name)}, ${c.amps} A, ${c.volts} V</title>`;
    let body = '';
    for (let k = 1; k < pts.length; k++) body += `<path d="${arc(pts[k - 1], pts[k], middle)}" fill="none"/>`;
    body += `<path d="M${pt(start)}L${pt(e)}" fill="none"/><polygon points="${tip}"/>`;
    body += pts.map(p => `<circle cx="${r1(p[0])}" cy="${r1(p[1])}" r="3.6"/>`).join('');
    lines += `<g class="c ${esc(c.type)}" data-n="${n}" stroke="${color}" fill="${color}" stroke-width="2.6">${title}${body}${legs[i]}</g>\n`;
    tags += `<g class="tag ${esc(c.type)}" data-n="${n}">${title}<circle cx="${r1(tag[0])}" cy="${r1(tag[1])}" r="11" fill="${color}" stroke="#fff" stroke-width="2"/>`
      + `<text x="${r1(tag[0])}" y="${r1(tag[1] + 4.6)}" text-anchor="middle" fill="#fff" font-family="sans-serif" font-size="13" font-weight="700">${n}</text></g>\n`;
  });

  const plan = imageHref ? `<image href="${esc(imageHref)}" width="${W}" height="${H}" opacity="0.62"/>` : '';
  const box = panel ? `<g class="panel"><rect x="${r1(panel.x - 9)}" y="${r1(panel.y - 6)}" width="18" height="12" fill="#14233a"/>`
    + `<text x="${r1(panel.x)}" y="${r1(panel.y - 10)}" text-anchor="middle" font-family="sans-serif" font-size="12" font-weight="700" fill="#14233a">Panel</text></g>` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" class="lines">${plan}\n<g class="circuits">\n${lines}</g>\n<g class="tags">\n${tags}</g>${box}</svg>`;
}
