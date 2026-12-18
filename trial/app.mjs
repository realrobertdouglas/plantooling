// The trial page: upload, mark the room, then one checked change at a time.
import * as P from './plan.mjs';
import * as S from './saves.mjs';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const reader = new URL('../reader/v1/', import.meta.url).href;
const TOOLS = { door: 'Door', outlet: 'Outlet', light: 'Ceiling light', sink: 'Sink', tub: 'Bathtub', shower: 'Shower' };
const RESULT = { pass: 'Passed', fail: 'Not allowed', pro: 'A pro must confirm', existing: 'Already a problem' };

let src, plan, pxPerFt, origin, stage, points, proposal, crop, zoom, doc, loading = 0;
let form, tool, shape, confirmed, request, answer, prompt, promptFor, card, slot;
function reset() {
  if (src) URL.revokeObjectURL(src.url);
  doc?.destroy?.(); doc = null;
  src = plan = pxPerFt = origin = proposal = card = null; points = []; crop = null; zoom = 1;
  form = { type: '', name: '', place: '' }; tool = 'door'; shape = 'box'; confirmed = false; request = answer = prompt = promptFor = '';
  // Where this plan is saved. `rev` counts its saves; `image` and `last` are what is already stored.
  slot = { id: P.newSession(), rev: 0, image: null, last: '', state: '', sample: false };
}
reset();
// Drops a plan or page that is still opening, so it can't land on top of what comes next.
function stopOpening() { $('pick').disabled = $('page').disabled = false; return ++loading }

let toastTimer;
function toast(t) { $('toast').textContent = t; $('toast').hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').hidden = true, 5000) }
async function copy(text, box) {
  try { await navigator.clipboard.writeText(text); toast('Copied. Paste it into your AI.') }
  catch { const d = box?.closest('details'); if (d) d.open = true; box?.focus(); box?.select(); toast('Press Ctrl+C or Cmd+C to copy the selected text.') }
}

// ---------- opening a plan ----------
async function toPicture(canvas) {
  const blob = await new Promise(done => canvas.toBlob(done, 'image/png'));
  if (!blob) throw Error('empty image');
  return { blob, w: canvas.width, h: canvas.height };
}
function usePicture({ blob, w, h }) {
  if (src) URL.revokeObjectURL(src.url);
  src = { blob, url: URL.createObjectURL(blob), w, h };
}
async function openPage(pdf, n) {
  const page = await pdf.getPage(n), size = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: Math.min(6, 3400 / Math.max(size.width, size.height)) });
  const c = document.createElement('canvas'); c.width = Math.ceil(viewport.width); c.height = Math.ceil(viewport.height);
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  // "print" drawing does not wait for the tab to be visible.
  await page.render({ canvasContext: g, viewport, intent: 'print' }).promise; page.cleanup();
  return c;
}
async function open(file) {
  if (!file) return;
  const pdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
  if (file.size > 24e6 || !(pdf || /^image\/(jpeg|png|webp)$/.test(file.type))) return toast('Choose a PDF, JPG, PNG or WebP up to 24 MB.');
  const mine = stopOpening(); $('pick').disabled = true; toast('Opening your plan…');
  let opened = null;
  try {
    let canvas, pages = 1;
    if (pdf) {
      const lib = await import(reader + 'pdf.min.js');
      lib.GlobalWorkerOptions.workerSrc = reader + 'pdf.worker.min.js';
      const task = lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false, maxImageSize: 25e6 });
      task.onPassword = () => task.destroy();
      opened = await task.promise; pages = opened.numPages; canvas = await openPage(opened, 1);
    } else {
      const bitmap = await createImageBitmap(file), k = Math.min(1, 3400 / Math.max(bitmap.width, bitmap.height));
      canvas = document.createElement('canvas'); canvas.width = Math.round(bitmap.width * k); canvas.height = Math.round(bitmap.height * k);
      const g = canvas.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, canvas.width, canvas.height); g.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    }
    const picture = await toPicture(canvas);
    if (mine !== loading) { opened?.destroy(); return }
    reset(); doc = opened; usePicture(picture);
    $('page').replaceChildren(...Array.from({ length: pages }, (_, i) => new Option(`${i + 1} of ${pages}`, i + 1)));
    $('toast').hidden = true; go('scale');
  } catch { opened?.destroy(); if (mine === loading) toast('This plan could not be opened. Try an unlocked PDF or an image.') }
  finally { if (mine === loading) $('pick').disabled = false }
}
$('pick').onclick = () => $('file').click();
$('file').onchange = e => { const f = e.target.files[0]; e.target.value = ''; open(f) };
$('page').onchange = async e => {
  const mine = stopOpening(); $('page').disabled = true;
  try { const picture = await toPicture(await openPage(doc, +e.target.value)); if (mine !== loading) return; usePicture(picture); points = []; pxPerFt = plan = null; go('scale') }
  catch { if (mine === loading) toast('That page could not be opened.') } finally { if (mine === loading) $('page').disabled = false }
};

const SAMPLES = {
  bathroom: { type: 'bathroom', name: 'Hall bathroom', w: 10, h: 8, door: ['W3', 1, 3.5], fixtures: [['shower', { x: 7, y: 0, w: 3, h: 5 }], ['sink', { x: 1, y: 0, w: 2, h: 1.8 }]], outlets: [['W1', 3.5, true]], lights: [[4, 4]] },
  bedroom: { type: 'bedroom', name: 'Bedroom 2', w: 14, h: 12, door: ['W3', 1, 4], fixtures: [], outlets: [['W1', 5], ['W1', 11], ['W2', 8], ['W3', 8], ['W4', 7]], lights: [[7, 6]] }
};
async function sample(key) {
  const mine = stopOpening(), s = SAMPLES[key], k = 60, m = 4 * k, c = document.createElement('canvas'), g = c.getContext('2d');
  c.width = s.w * k + 2 * m; c.height = s.h * k + 2 * m;
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.translate(m, m); g.strokeStyle = g.fillStyle = '#23364f';
  g.lineWidth = 14; g.strokeRect(-7, -7, s.w * k + 14, s.h * k + 14);
  const [, a, b] = s.door; g.save(); g.strokeStyle = '#fff'; g.lineWidth = 18; g.beginPath(); g.moveTo(a * k, s.h * k + 7); g.lineTo(b * k, s.h * k + 7); g.stroke(); g.restore();
  g.lineWidth = 2; g.beginPath(); g.moveTo(a * k, s.h * k); g.lineTo(a * k, (s.h - b + a) * k); g.arc(a * k, s.h * k, (b - a) * k, -Math.PI / 2, 0); g.stroke();
  g.font = '20px sans-serif'; g.textAlign = 'center';
  for (const [kind, f] of s.fixtures) { g.strokeRect(f.x * k, f.y * k, f.w * k, f.h * k); g.fillText(kind.toUpperCase(), (f.x + f.w / 2) * k, (f.y + f.h / 2) * k + 7) }
  g.fillText(s.name.toUpperCase(), s.w * k / 2, s.h * k * .72); g.fillText(`${s.w}'-0"`, s.w * k / 2, -100);
  g.save(); g.translate(-205, s.h * k / 2); g.rotate(-Math.PI / 2); g.fillText(`${s.h}'-0"`, 0, 0); g.restore();
  const picture = await toPicture(c); if (mine !== loading) return;
  reset(); usePicture(picture); slot.sample = true; $('toast').hidden = true;
  pxPerFt = k; origin = { x: m, y: m }; form = { type: s.type, name: s.name, place: '' };
  plan = P.startPlan({ ...form, outline: [[0, 0], [s.w, 0], [s.w, s.h], [0, s.h]].map(([x, y]) => ({ x, y })) });
  P.markDoor(plan, ...s.door); s.fixtures.forEach(f => P.markFixture(plan, ...f)); s.outlets.forEach(o => P.markOutlet(plan, ...o)); s.lights.forEach(l => P.markLight(plan, ...l));
  fitRoom(); go('marks');
}
document.querySelectorAll('[data-sample]').forEach(b => b.onclick = () => sample(b.dataset.sample));

// ---------- saving ----------
let writing = Promise.resolve(), waiting = 0, typing;
// Called after every step. Saves start once the room is outlined, or for a sample
// room once the customer starts making changes. A suggestion that is still waiting is
// kept as the pasted answer, so it is checked again instead of trusted.
function save() {
  clearTimeout(typing); typing = null;
  const to = slot, picture = src;
  if (!plan || to.state === 'conflict' || to.sample && stage === 'marks') return showSaveState();
  // A copy, because the live plan can change again before the browser has written this one.
  const data = JSON.stringify({ plan, pxPerFt, origin, form, confirmed, stage, request, answer, prompt, promptFor, w: picture.w, h: picture.h });
  if (data === to.last) return showSaveState();
  to.last = data; waiting++; showSaveState();
  writing = writing.then(async () => {
    if (to.state === 'conflict') return;
    const rev = await S.writeSave(to.id, to.rev, JSON.parse(data), to.image === picture.blob ? null : picture.blob);
    if (rev === null) { to.state = 'conflict'; return }
    // Ask the browser not to clear saved plans when it runs low on space.
    if (rev === 1) navigator.storage?.persist?.().catch(() => {});
    to.rev = rev; to.image = picture.blob; to.state = 'saved';
  }).catch(() => { to.state = 'failed'; to.last = '' }).then(() => { waiting--; showSaveState() });
}
function saveSoon() { clearTimeout(typing); typing = setTimeout(save, 400) }
function showSaveState() {
  const bad = { conflict: 'Not saving: this plan was changed or deleted in another tab. Close it and open it again.', failed: 'Not saved: this browser is out of space or blocks saving. Print the hand-off before you close this tab.' }[slot.state];
  $('saved').textContent = !stage || !plan ? '' : bad || (slot.state === 'saved' ? 'Saved in this browser' : '');
  $('saved').classList.toggle('bad', !!bad);
}
async function showSaves() {
  let all = []; try { all = await S.listSaves() } catch { /* saving is blocked here; the page still works */ }
  $('saves').hidden = !all.length;
  $('saveList').innerHTML = all.map(r => {
    const ok = r.format === S.SAVE_FORMAT, n = ok ? P.activeChanges(r.plan).length : 0, name = ok ? r.plan.room.name || P.ROOM_TYPES[r.plan.room.type] : 'Saved plan';
    return `<li><span><b>${esc(name)}</b><br><span class="muted">${ok ? `${n} approved change${n === 1 ? '' : 's'}` : 'Made with another version of this page, so it can’t be opened'} · saved ${esc(new Date(r.savedAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }))}</span></span>
     <span class="row">${ok ? `<button data-open="${esc(r.id)}" aria-label="Continue ${esc(name)}">Continue</button>` : ''}<button class="link" data-delete="${esc(r.id)}" aria-label="Delete ${esc(name)}">Delete</button></span></li>`;
  }).join('');
  $('saveList').querySelectorAll('[data-open]').forEach(b => b.onclick = () => resume(b.dataset.open));
  $('saveList').querySelectorAll('[data-delete]').forEach(b => b.onclick = async () => {
    if (!confirm('Delete this saved plan and its changes? This can’t be undone.')) return;
    try { await S.deleteSave(b.dataset.delete) } catch { toast('That plan could not be deleted.') }
    showSaves();
  });
}
async function resume(id) {
  const mine = stopOpening(); let found = null;
  try { found = await S.loadSave(id) } catch { /* reported below */ }
  if (mine !== loading) return;
  if (!found) { toast('That plan could not be opened.'); return showSaves() }
  const { record: r, image: blob } = found;
  reset(); usePicture({ blob, w: r.w, h: r.h });
  ({ plan, pxPerFt, origin, form, confirmed, request, answer, prompt, promptFor } = r);
  const { rev, format, savedAt, id: _, ...data } = r;
  slot = { id, rev, image: blob, last: JSON.stringify(data), state: 'saved', sample: false };
  $('toast').hidden = true; fitRoom(); go(r.stage);
}

// ---------- drawing ----------
const px = p => ({ x: origin.x + p.x * pxPerFt, y: origin.y + p.y * pxPerFt });
const toRoom = p => ({ x: (p.x - origin.x) / pxPerFt, y: (p.y - origin.y) / pxPerFt });
function roomBox() {
  const xs = plan.outline.map(p => p.x), ys = plan.outline.map(p => p.y), m = 3.5, a = px({ x: -m, y: -m });
  return { x: a.x, y: a.y, w: (Math.max(...xs) + 2 * m) * pxPerFt, h: (Math.max(...ys) + 2 * m) * pxPerFt };
}
function fitRoom() { crop = roomBox(); zoom = 1 }
function symbol(item, style, label = true) {
  const p = px(P.pointOf(plan, item)), r = .3 * pxPerFt, line = (a, b, c, d) => `<path d="M${p.x + a * r} ${p.y + b * r}L${p.x + c * r} ${p.y + d * r}"/>`;
  const look = { old: ['#102440', '#fff', ''], new: ['#0a7a55', '#c8f0de', ''], maybe: ['#1b4ed1', '#dce7ff', `stroke-dasharray="${r * .4} ${r * .25}"`], gone: ['#b63a25', '#fff', ''] }[style];
  const body = style === 'gone' ? line(-.8, -.8, .8, .8) + line(-.8, .8, .8, -.8) : item.kind === 'outlet' ? line(-.3, -.6, -.3, .6) + line(.3, -.6, .3, .6) : line(-1, 0, 1, 0) + line(0, -1, 0, 1);
  const name = esc(item.id) + (style === 'gone' ? ' removed' : '');
  return `<g fill="none" stroke="${look[0]}" stroke-width="${r * .17}"><circle cx="${p.x}" cy="${p.y}" r="${r}" fill="${look[1]}" ${look[2]}/>${body}` +
    (label ? `<text x="${p.x + r * 1.3}" y="${p.y - r * .8}" font-size="${r * 1.5}" font-weight="700" font-family="sans-serif" fill="${look[0]}" stroke="#fff" stroke-width="${r * .35}" paint-order="stroke">${name}</text>` : '') + '</g>';
}
function overlay({ items, showChanges = true, pending = null }) {
  let h = '';
  const w = .07 * pxPerFt, poly = plan.outline.map(p => { const q = px(p); return q.x + ',' + q.y }).join(' ');
  h += `<polygon points="${poly}" fill="#1b4ed1" fill-opacity=".04" stroke="#1b4ed1" stroke-width="${w}"/>`;
  for (const d of plan.doors) { const wall = P.wallOf(plan, d.wall), a = px(P.pointOnWall(wall, d.from)), b = px(P.pointOnWall(wall, d.to)); h += `<path d="M${a.x} ${a.y}L${b.x} ${b.y}" stroke="#e39a2d" stroke-width="${w * 2.6}"/>` }
  for (const f of plan.fixtures) { const a = px(f); h += `<rect x="${a.x}" y="${a.y}" width="${f.w * pxPerFt}" height="${f.h * pxPerFt}" fill="#4d9fbe" fill-opacity=".16" stroke="#2f7f9e" stroke-width="${w}"/>` }
  for (const wall of plan.walls) { const m = P.pointOnWall(wall, wall.length / 2), c = { top: [0, -.9], bottom: [0, 1.2], left: [-2.1, 0], right: [2.1, 0] }[wall.side], p = px({ x: m.x + c[0], y: m.y + c[1] }); h += `<text x="${p.x}" y="${p.y}" text-anchor="middle" font-size="${.42 * pxPerFt}" font-family="sans-serif" fill="#1b4ed1" stroke="#fff" stroke-width="${.1 * pxPerFt}" paint-order="stroke">${wall.id} · ${esc(P.feet(wall.length))}</text>` }
  const first = plan.original || items;
  if (showChanges) for (const o of first) { const now = items.find(i => i.id === o.id); if (!now || JSON.stringify(P.pointOf(plan, now)) !== JSON.stringify(P.pointOf(plan, o))) h += symbol(o, 'gone', !now) }
  for (const i of items) {
    if (pending?.old?.id === i.id) { h += symbol(i, 'gone', !pending.item); continue }
    const o = first.find(x => x.id === i.id); h += symbol(i, showChanges && JSON.stringify(o) !== JSON.stringify(i) ? 'new' : 'old');
  }
  if (pending?.item) h += symbol(pending.item, 'maybe');
  return h;
}
const viewBox = b => `${b.x} ${b.y} ${b.w} ${b.h}`;
const image = () => `<image href="${src.url}" width="${src.w}" height="${src.h}"/>`;
function draw() {
  const v = $('view'), b = crop || { x: 0, y: 0, w: src.w, h: src.h };
  v.setAttribute('viewBox', viewBox(b)); v.style.width = v.style.height = zoom * 100 + '%';
  let h = image();
  if (plan) h += overlay({ items: plan.items, pending: proposal });
  const r = b.w / 180 / zoom;
  if (points.length > 1 && stage === 'outline' && shape === 'free' || points.length > 1 && stage === 'scale') h += `<polyline points="${points.map(p => p.x + ',' + p.y).join(' ')}" fill="none" stroke="#1b4ed1" stroke-width="${r / 2}"/>`;
  for (const p of points) h += `<circle cx="${p.x}" cy="${p.y}" r="${r}" fill="#1b4ed1" fill-opacity=".35" stroke="#1b4ed1" stroke-width="${r / 4}"/>`;
  v.innerHTML = h; v.classList.toggle('marking', stage !== 'changes');
}
$('zoomIn').onclick = () => { zoom = Math.min(8, zoom * 1.5); draw() };
$('zoomOut').onclick = () => { zoom = Math.max(1, zoom / 1.5); draw() };
$('whole').onclick = () => { crop = null; zoom = 1; draw() };
$('fit').onclick = () => { fitRoom(); draw() };

// ---------- clicking on the plan ----------
const straighten = (from, p) => { const dx = Math.abs(p.x - from.x), dy = Math.abs(p.y - from.y); return dy < dx * .14 ? { x: p.x, y: from.y } : dx < dy * .14 ? { x: from.x, y: p.y } : p };
$('view').onclick = e => {
  if (!['scale', 'outline', 'marks'].includes(stage)) return;
  const q = new DOMPoint(e.clientX, e.clientY).matrixTransform($('view').getScreenCTM().inverse()); let p = { x: q.x, y: q.y };
  if (p.x < 0 || p.y < 0 || p.x > src.w || p.y > src.h) return;
  if (stage === 'scale') { if (points.length > 1) points = []; points.push(points.length ? straighten(points[0], p) : p); return render() }
  if (stage === 'outline') {
    if (shape === 'box') { points.push(p); if (points.length === 2) { const [a, b] = points; return finishOutline([a, { x: b.x, y: a.y }, b, { x: a.x, y: b.y }]) } return render() }
    const near = (crop?.w || src.w) / 70 / zoom;
    if (points.length > 2 && Math.hypot(p.x - points[0].x, p.y - points[0].y) < near) return finishOutline(points);
    if (points.length) p = straighten(points.at(-1), p);
    points.push(p); return render();
  }
  mark(p);
};
function finishOutline(corners) {
  // Line the last corner up with the first when they almost match.
  const pts = corners.map(p => ({ ...p })), last = pts.at(-1), fixed = straighten(pts[0], last); if (shape === 'free') Object.assign(last, fixed);
  points = [];
  try {
    plan = P.startPlan({ ...form, outline: pts.map(p => ({ x: p.x / pxPerFt, y: p.y / pxPerFt })) });
    origin = { x: Math.min(...pts.map(p => p.x)), y: Math.min(...pts.map(p => p.y)) };
    confirmed = false; fitRoom(); go('marks');
  } catch (e) { plan = null; toast(e.message); render() }
}
function mark(p) {
  const r = toRoom(p);
  try {
    if (tool === 'light') P.markLight(plan, r.x, r.y);
    else if (tool === 'outlet') { const w = P.nearestWall(plan, r); if (w.distance > 1.5) throw Error('Click closer to a wall.'); P.markOutlet(plan, w.wall, w.along) }
    else {
      points.push(p); if (points.length < 2) return render();
      const [a, b] = points.map(toRoom); points = [];
      if (tool === 'door') { const m = P.nearestWall(plan, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }), on = q => { const w = P.wallOf(plan, m.wall), flat = ['top', 'bottom'].includes(w.side), s = flat ? q.x - Math.min(w.a.x, w.b.x) : q.y - Math.min(w.a.y, w.b.y); return s * w.length / (flat ? Math.abs(w.b.x - w.a.x) : Math.abs(w.b.y - w.a.y)) }; if (m.distance > 1.5) throw Error('Click both sides of the door, on the wall.'); P.markDoor(plan, m.wall, on(a), on(b)) }
      else P.markFixture(plan, tool, { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) });
    }
    confirmed = false;
  } catch (e) { toast(e.message) }
  render();
}

// ---------- panels ----------
const HINTS = {
  scale: () => points.length === 2 ? 'Now type that length' : points.length ? 'Click the other end' : 'Click one end of a length you know',
  outline: () => !form.type ? 'Choose the kind of room first' : shape === 'box' ? (points.length ? 'Click the opposite corner' : 'Click one inside corner of the room') : points.length > 2 ? 'Click the first corner again to finish' : 'Click each inside corner in order',
  marks: () => ({ door: points.length ? 'Click the other side of the door' : 'Click one side of a door', outlet: 'Click each outlet', light: 'Click each ceiling light' }[tool] || (points.length ? 'Click the opposite corner' : `Click one corner of the ${P.FIXTURES[tool]}`)),
  changes: () => ''
};
function go(next) { stage = next; points = []; render(); $('right').querySelector('h2')?.scrollIntoView({ block: 'nearest' }) }
function render() {
  save();
  const open = stage && stage !== 'packet';
  $('start').hidden = !!stage; $('work').hidden = !open; $('packet').hidden = stage !== 'packet';
  $('restart').hidden = !stage;
  const step = { scale: 1, outline: 1, marks: 1, changes: 2, packet: 3 }[stage] ?? 0;
  [...$('steps').children].forEach((li, i) => i === step ? li.setAttribute('aria-current', 'step') : li.removeAttribute('aria-current'));
  if (stage === 'packet') return packet(); if (!open) return;
  $('pageBox').hidden = !doc || doc.numPages < 2 || !['scale', 'outline'].includes(stage); $('fit').hidden = !plan;
  $('hint').textContent = HINTS[stage](); draw(); ({ scale: scalePanel, outline: outlinePanel, marks: marksPanel, changes: changesPanel })[stage]();
}
const panel = h => { $('right').innerHTML = h };
const on = (id, fn) => { const el = $(id); if (el) el.onclick = fn };

function scalePanel() {
  panel(`<h2>Set the scale</h2><p>Click both ends of a length printed on the plan, such as a wall marked 12'-6". Zoom in for accuracy.</p>
   <label class="field">How long is it?<input id="len" placeholder="12'-6&quot; or 12.5" ${points.length < 2 ? 'disabled' : ''}></label>
   <div class="row"><button id="ok" class="solid" ${points.length < 2 ? 'disabled' : ''}>Use this scale</button><button id="again">Start over</button></div>`);
  if (points.length === 2) $('len').focus({ preventScroll: true });
  const use = () => {
    const n = P.parseFeet($('len').value), d = Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y);
    if (!n || n > 500) return toast("Type a length like 12'-6\" or 12.5.");
    if (d < 20) return toast('Those two points are too close together. Pick a longer length.');
    pxPerFt = d / n; go('outline');
  };
  on('ok', use); $('len').onkeydown = e => { if (e.key === 'Enter') use() }; on('again', leave);
}
function outlinePanel() {
  panel(`<h2>Outline the room</h2>
   <label class="field">Kind of room<select id="type"><option value="">Choose…</option>${Object.entries(P.ROOM_TYPES).map(([k, v]) => `<option value="${k}" ${form.type === k ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select></label>
   <label class="field">Room name <span class="muted">optional</span><input id="name" maxlength="60" value="${esc(form.name)}"></label>
   <label class="field">City and state <span class="muted">shown on the hand-off only</span><input id="place" maxlength="80" value="${esc(form.place)}"></label>
   <p>Use the inside face of the walls.</p>
   <div class="row"><button id="box" class="${shape === 'box' ? 'on' : ''}">Rectangle</button><button id="free" class="${shape === 'free' ? 'on' : ''}">Other shape</button>${points.length ? '<button id="back1">Undo last click</button>' : ''}</div>
   <p><button id="rescale" class="link">Set the scale again</button></p>`);
  $('type').onchange = e => { form.type = e.target.value; $('hint').textContent = HINTS.outline() };
  $('name').oninput = e => form.name = e.target.value; $('place').oninput = e => form.place = e.target.value;
  on('box', () => { shape = 'box'; points = []; render() }); on('free', () => { shape = 'free'; points = []; render() });
  on('back1', () => { points.pop(); render() }); on('rescale', () => go('scale'));
}
function marksPanel() {
  const rows = [
    ...plan.doors.map((d, i) => ['doors', i, `Door, ${P.feet(d.to - d.from)} wide on ${d.wall}`]),
    ...plan.fixtures.map((f, i) => ['fixtures', i, `${f.kind[0].toUpperCase() + f.kind.slice(1)}, ${P.feet(f.w)} × ${P.feet(f.h)}`]),
    ...plan.items.map((o, i) => ['items', i, `${o.id}: ${P.describeItem(plan, o)}`])];
  panel(`<h2>Mark what is already there</h2><p>Check the wall lengths against your plan first. Then mark every door, outlet, ceiling light, sink, tub and shower.</p>
   <div class="row" role="group" aria-label="What to mark">${Object.entries(TOOLS).map(([k, v]) => `<button data-tool="${k}" aria-pressed="${k === tool}" class="${k === tool ? 'on' : ''}">${v}</button>`).join('')}</div>
   <ul class="marks">${rows.map(([list, i, t]) => `<li><span>${esc(t)}</span><button class="link" data-drop="${list}:${i}" aria-label="Remove ${esc(t)}">Remove</button></li>`).join('') || '<li class="muted">Nothing marked yet.</li>'}</ul>
   <label class="check"><input type="checkbox" id="sure" ${confirmed ? 'checked' : ''}><span>I compared this with my plan. The sizes are right and nothing above is missing.</span></label>
   <div class="row"><button id="ok" class="solid" ${confirmed ? '' : 'disabled'}>Start making changes</button><button id="redo">Redo the outline</button></div>
   <p class="muted">The checks can only protect you from what is marked here.</p>`);
  $('right').querySelectorAll('[data-tool]').forEach(b => b.onclick = () => { tool = b.dataset.tool; points = []; render() });
  $('right').querySelectorAll('[data-drop]').forEach(b => b.onclick = () => { const [l, i] = b.dataset.drop.split(':'); plan[l].splice(+i, 1); confirmed = false; render() });
  $('sure').onchange = e => { confirmed = e.target.checked; $('ok').disabled = !confirmed; save() };
  on('ok', () => { P.confirmPlan(plan); go('changes') }); on('redo', () => { plan = null; crop = null; zoom = 1; go('outline') });
}

const checkList = checks => `<ul class="checks">${checks.map(c => `<li class="${c.result}"><span class="badge">${RESULT[c.result]}</span><b>${esc(c.title)}</b>${esc(c.detail)}${c.result === 'existing' ? ' This change does not make it worse.' : ''} ${c.cite ? `<span class="cite">${esc(c.cite)}</span>` : ''}</li>`).join('')}</ul>`;
const order = { fail: 0, existing: 1, pro: 2, pass: 3 };
function changesPanel() {
  const done = P.activeChanges(plan), busy = !!proposal;
  let c = '';
  if (card?.kind === 'refused') c = `<div class="card bad"><h3>${card.blocked ? 'Not allowed here' : 'This answer can’t be used'}</h3>${card.blocked ? checkList(card.checks.filter(k => k.result === 'fail')) : `<ul>${card.reasons.map(r => `<li>${esc(r)}</li>`).join('')}</ul>`}<p>Your plan has not changed.</p><button id="fix" class="solid">Copy a correction for your AI</button></div>`;
  if (card?.kind === 'question') c = `<div class="card ask"><h3>Your AI needs to know</h3><p>${esc(card.question)}</p><label class="field">Your answer<input id="reply" maxlength="300"></label><button id="sendReply" class="solid">Add my answer to the prompt</button></div>`;
  if (card?.kind === 'pro') c = `<div class="card ask"><h3>This needs a professional</h3><p><b>${esc(card.who)}:</b> ${esc(card.question)}</p><p>Your plan has not changed. This is saved for the hand-off.</p></div>`;
  if (busy) c = `<div class="card good"><h3>Your AI suggests</h3><p><b>${esc(P.describeChange(plan, { change: proposal.change, before: proposal.old, after: proposal.item }))}</b></p><p>Its reason: ${esc(proposal.change.reason)}</p><p class="muted">It is drawn in blue on your plan.</p>
    ${checkList([...proposal.checks].sort((a, b) => order[a.result] - order[b.result]))}
    <div class="row"><button id="yes" class="solid">Approve this change</button><button id="no">Discard</button></div></div>`;
  panel(`<p class="session">Session <b>${plan.session}</b> · plan version <b>${plan.version}</b></p>
   ${c}
   ${busy ? '' : `<h2>${done.length ? 'What should change next?' : 'What do you want to change?'}</h2>
   ${plan.stillToDo ? `<div class="card"><b>Still to do:</b> ${esc(plan.stillToDo)} <p><button id="more">Continue with this</button></p></div>` : ''}
   <label class="field">Say it in your own words<textarea id="request" rows="3" maxlength="600" placeholder="Add an outlet by the window for a lamp">${esc(request)}</textarea></label>
   <button id="make" class="solid">Copy the prompt for my AI</button>
   ${prompt ? `<details><summary>See the prompt</summary><textarea id="prompt" class="mono" rows="10" readonly>${esc(prompt)}</textarea></details>` : ''}
   <label class="field">Paste your AI’s answer<textarea id="answer" rows="5" class="mono" ${prompt ? '' : 'disabled'}>${esc(answer)}</textarea></label>
   <button id="check" ${prompt ? '' : 'disabled'}>Check this answer</button>`}
   <h3>Approved changes</h3>
   ${done.length ? `<ol>${done.map(h => `<li>${esc(P.describeChange(plan, h))}</li>`).join('')}</ol>` : '<p class="muted">None yet.</p>'}
   ${busy ? '' : `<div class="row">${done.length ? '<button id="undo">Undo the last one</button>' : ''}<button id="hand" ${done.length || plan.forPros.length ? '' : 'disabled'}>Prepare the hand-off</button></div>`}`);
  if ($('request')) $('request').oninput = e => { request = e.target.value; saveSoon() };
  if ($('answer')) $('answer').oninput = e => { answer = e.target.value; saveSoon() };
  on('more', () => { request = plan.stillToDo; plan.stillToDo = ''; render(); $('request').focus() });
  on('make', () => {
    if (!request.trim()) return toast('Say what you want to change first.');
    const stop = P.stopFor(request);
    if (stop) { savePro(stop.who, `${stop.why} Request: “${request.trim()}”`); prompt = answer = ''; return render() }
    if (promptFor !== request) plan.notes = [];
    givePrompt(null);
  });
  on('check', () => {
    if (request !== promptFor) return toast('Your request changed. Copy the new prompt first.');
    const r = P.readAnswer(plan, answer); card = null;
    if (r.status === 'ready') proposal = r;
    else if (r.status === 'refused') card = { kind: 'refused', reasons: r.reasons };
    else if (r.status === 'blocked') card = { kind: 'refused', blocked: true, checks: r.checks, reasons: r.checks.filter(k => k.result === 'fail').map(k => `${k.title}: ${k.detail}${k.cite ? ` (${k.cite})` : ''}`) };
    else if (r.status === 'question') card = { kind: 'question', question: r.question };
    else savePro(r.who, r.question);
    render(); $('right').scrollIntoView({ block: 'nearest' });
  });
  on('fix', () => givePrompt(card.reasons));
  on('sendReply', () => { const a = $('reply').value.trim(); if (!a) return toast('Type your answer first.'); plan.notes.push({ question: card.question, answer: a }); givePrompt(null) });
  on('yes', () => { plan = P.approve(plan, proposal, request.trim()); proposal = null; plan.notes = []; request = answer = prompt = promptFor = ''; render() });
  on('no', () => { proposal = null; answer = ''; render() });
  on('undo', () => { plan = P.undo(plan); card = null; prompt = answer = promptFor = ''; render() });
  on('hand', () => go('packet'));
}
function savePro(who, question) { if (!plan.forPros.some(q => q.question === question)) plan.forPros.push({ who, question }); card = { kind: 'pro', who, question } }
function givePrompt(refusal) { prompt = P.makePrompt(plan, request, refusal); promptFor = request; answer = ''; card = null; render(); copy(prompt, $('prompt')) }

// ---------- hand-off ----------
function packet() {
  const done = P.activeChanges(plan), b = viewBox(roomBox());
  const asks = [...plan.forPros.map(q => `<b>${esc(q.who)}:</b> ${esc(q.question)}`)], seen = new Map();
  for (const h of done) for (const c of h.checks) if (c.result === 'pro') { const k = c.title + c.detail, at = seen.get(k) || { c, ids: [] }; at.ids.push((h.after || h.before).id); seen.set(k, at) }
  for (const { c, ids } of seen.values()) asks.push(`<b>${esc(c.title)} (${ids.join(', ')}):</b> ${esc(c.detail)} ${c.cite ? `<span class="cite">${esc(c.cite)}</span>` : ''}`);
  const short = P.auditRoom(plan).filter(c => c.result !== 'pass');
  $('packet').innerHTML = `<div class="row noprint"><button id="print" class="solid">Print or save as PDF</button><button id="back">Back to changes</button></div>
   <p class="warn">PRELIMINARY · NOT FOR CONSTRUCTION</p><h1>${esc(plan.room.name || P.ROOM_TYPES[plan.room.type])}: electrical changes</h1>
   <dl><dt>Room</dt><dd>${esc(P.ROOM_TYPES[plan.room.type])}</dd><dt>Location</dt><dd>${esc(plan.room.place || 'Not given')}</dd><dt>Code used</dt><dd>Selected rules from ${P.CODE}, homes only. State and city changes were not checked.</dd><dt>Plan version</dt><dd>${plan.version} · session ${plan.session}</dd><dt>Prepared</dt><dd>${esc(new Date().toLocaleDateString(undefined, { dateStyle: 'long' }))}</dd></dl>
   <div class="two"><figure><figcaption>Original</figcaption><svg viewBox="${b}">${image()}${overlay({ items: plan.original, showChanges: false })}</svg></figure>
   <figure><figcaption>With approved changes</figcaption><svg viewBox="${b}">${image()}${overlay({ items: plan.items })}</svg></figure></div>
   <p class="muted">Black: already there. Green: approved change. Red X: removed or old location. Sizes come from the customer’s marks on a 2D plan. Measure on site.</p>
   <h2>Approved changes</h2>${done.length ? `<ol>${done.map(h => `<li><b>${esc(P.describeChange(plan, h))}</b><br>Customer asked: “${esc(h.request)}”<br>Passed: ${esc(h.checks.filter(c => c.result === 'pass').map(c => c.title + (c.cite ? ` (${c.cite})` : '')).join('; ') || 'none')}</li>`).join('')}</ol>` : '<p>None.</p>'}
   <h2>For the professional to confirm</h2>${asks.length ? `<ul>${asks.map(a => `<li>${a}</li>`).join('')}</ul>` : '<p>Nothing listed.</p>'}
   ${short.length ? `<h2>Problems still in this room</h2><ul>${short.map(c => `<li><b>${esc(c.title)}:</b> ${esc(c.detail)} <span class="cite">${esc(c.cite)}</span></li>`).join('')}</ul>` : ''}
   <h2>Not checked</h2><p>Circuits, panel capacity, wire sizes, switches, smoke alarms, countertops, ceiling height, framing, and anything not marked on the plan. These checks are not a permit, an inspection or professional approval.</p>
   <h2>Professional review</h2><dl><dt>Name</dt><dd>______________________________</dd><dt>License</dt><dd>______________________________</dd><dt>Date</dt><dd>______________________________</dd></dl>`;
  on('print', () => print()); on('back', () => go('changes')); scrollTo(0, 0);
}
const unsaved = () => !!plan && (!!typing || waiting > 0 || ['failed', 'conflict'].includes(slot.state));
async function leave() {
  if (typing) save();
  await writing;
  if (unsaved() && !confirm('Close this plan? Your latest work on it is not saved and will be lost.')) return;
  stopOpening(); reset(); stage = null; render(); showSaves();
}
$('restart').onclick = leave;
addEventListener('visibilitychange', () => { if (document.hidden && typing) save() });
addEventListener('beforeunload', e => { if (unsaved()) e.preventDefault() });
showSaves();
