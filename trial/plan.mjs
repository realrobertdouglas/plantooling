// One-room electrical trial: the plan record, the change format and the checks.
// No page code here, so every rule can be tested with `node trial/tests.mjs`.
//
// The AI only ever proposes. Everything in this file decides whether a proposal
// is understood, whether it is safe to show for approval, and what changes when
// a person approves it. Distances are feet. x runs right, y runs down the page.

export const FORMAT = 'plantooling-change/1';
export const CODE = 'NEC 2023';
export const ROOM_TYPES = {
  bedroom: 'Bedroom', living: 'Living, dining or family room', office: 'Office or den',
  kitchen: 'Kitchen', bathroom: 'Bathroom', laundry: 'Laundry', hallway: 'Hallway'
};
const LIVING = ['bedroom', 'living', 'office', 'kitchen'];
const WET = ['tub', 'shower'];
export const FIXTURES = { tub: 'bathtub', shower: 'shower', sink: 'sink' };
const LIGHT_TYPES = ['recessed', 'surface', 'pendant', 'track', 'ceiling_fan'];

const round = n => Math.round(n * 100) / 100;
const clone = v => JSON.parse(JSON.stringify(v));
export function feet(n) {
  let inches = Math.round(n * 12);
  const sign = inches < 0 ? '-' : ''; inches = Math.abs(inches);
  return sign + Math.floor(inches / 12) + "'-" + (inches % 12) + '"';
}
// Accepts 12, 12.5, 12', 12'6", 12'-6", 12 ft 6 in, 30"
export function parseFeet(text) {
  const t = String(text).trim().toLowerCase().replace(/[’′]/g, "'").replace(/[”″]/g, '"')
    .replace(/feet|foot|ft\.?/g, "'").replace(/inches|inch|in\.?/g, '"').replace(/\s+/g, '');
  let m = t.match(/^(\d+(?:\.\d+)?)'?$/);
  if (m) return +m[1];
  m = t.match(/^(\d+)'-?(\d+(?:\.\d+)?)"?$/);
  if (m && +m[2] < 12) return +m[1] + m[2] / 12;
  m = t.match(/^(\d+(?:\.\d+)?)"$/);
  return m ? m[1] / 12 : null;
}

// ---------- geometry ----------
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const signedArea = p => p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a.x * b.y - b.x * a.y }, 0) / 2;
function inside(pt, poly) {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a.y > pt.y) !== (b.y > pt.y) && pt.x < (b.x - a.x) * (pt.y - a.y) / (b.y - a.y) + a.x) hit = !hit;
  }
  return hit;
}
function nearestOnSegment(p, a, b) {
  const l = dist(a, b), t = Math.max(0, Math.min(1, ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / (l * l)));
  const q = { x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) };
  return { t, distance: dist(p, q) };
}
function crosses(a, b, c, d) {
  const o = (p, q, r) => Math.sign((q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x));
  return o(a, b, c) !== o(a, b, d) && o(c, d, a) !== o(c, d, b);
}
const toBox = (p, f) => Math.hypot(Math.max(f.x - p.x, 0, p.x - f.x - f.w), Math.max(f.y - p.y, 0, p.y - f.y - f.h));

// Walls run clockwise. People and AIs measure from the left or top end instead,
// so `along` uses that end and `flip` converts it back.
function makeWalls(outline) {
  let start = 0;
  return outline.map((a, i) => {
    const b = outline[(i + 1) % outline.length], length = dist(a, b);
    const flat = Math.abs(b.x - a.x) >= Math.abs(b.y - a.y);
    const flip = flat ? b.x < a.x : b.y < a.y;
    const side = flat ? (b.x > a.x ? 'top' : 'bottom') : (b.y > a.y ? 'right' : 'left');
    const wall = { id: 'W' + (i + 1), side, measuredFrom: flat ? 'left' : 'top', length, a, b, flip, start };
    start += length;
    return wall;
  });
}
export const wallOf = (plan, id) => plan.walls.find(w => w.id === id);
export function pointOnWall(wall, along) {
  const t = (wall.flip ? wall.length - along : along) / wall.length;
  return { x: wall.a.x + t * (wall.b.x - wall.a.x), y: wall.a.y + t * (wall.b.y - wall.a.y) };
}
export function nearestWall(plan, p) {
  return plan.walls.map(w => {
    const n = nearestOnSegment(p, w.a, w.b), s = n.t * w.length;
    return { wall: w.id, along: round(w.flip ? w.length - s : s), distance: n.distance };
  }).sort((a, b) => a.distance - b.distance)[0];
}
export const pointOf = (plan, item) => item.kind === 'outlet' ? pointOnWall(wallOf(plan, item.wall), item.along) : { x: item.x, y: item.y };
export function describeItem(plan, item) {
  if (item.kind === 'light') return `${feet(item.x)} from the left and ${feet(item.y)} from the top of the room`;
  const w = wallOf(plan, item.wall);
  return `${w.side} wall (${w.id}), ${feet(item.along)} from its ${w.measuredFrom} end`;
}

// ---------- plan record ----------
export function newSession() {
  const set = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', bytes = crypto.getRandomValues(new Uint8Array(12));
  const s = [...bytes].map(b => set[b % set.length]).join('');
  return 'PT-' + s.slice(0, 4) + '-' + s.slice(4, 8) + '-' + s.slice(8);
}
export function startPlan({ name = '', type, place = '', outline }) {
  if (!ROOM_TYPES[type]) throw Error('Choose the kind of room.');
  if (!Array.isArray(outline) || outline.length < 3) throw Error('Mark at least three corners.');
  let pts = outline.map(p => ({ x: p.x, y: p.y }));
  for (let i = 0; i < pts.length; i++) {
    if (dist(pts[i], pts[(i + 1) % pts.length]) < .25) throw Error('Two corners are in the same place.');
    for (let j = i + 2; j < pts.length; j++) if (!(i === 0 && j === pts.length - 1) && crosses(pts[i], pts[i + 1], pts[j], pts[(j + 1) % pts.length])) throw Error('The room outline crosses itself.');
  }
  const area = signedArea(pts);
  if (Math.abs(area) < 6) throw Error('That room is too small. Check the scale.');
  if (Math.abs(area) > 5000) throw Error('That room is too large. Check the scale.');
  if (area < 0) pts.reverse();
  const left = Math.min(...pts.map(p => p.x)), top = Math.min(...pts.map(p => p.y));
  pts = pts.map(p => ({ x: p.x - left, y: p.y - top }));
  const first = pts.reduce((best, p, i) => p.x + p.y < pts[best].x + pts[best].y - .01 ? i : best, 0);
  pts = [...pts.slice(first), ...pts.slice(0, first)];
  return {
    session: newSession(), version: 1, room: { name: String(name).slice(0, 60), type, place: String(place).slice(0, 80) },
    outline: pts, walls: makeWalls(pts), doors: [], fixtures: [], items: [], original: null,
    nextId: { outlet: 1, light: 1 }, history: [], notes: [], forPros: [], stillToDo: ''
  };
}
// Marking what is already on the plan. Only allowed before the plan is confirmed.
function marking(plan) { if (plan.original) throw Error('The plan is already confirmed.') }
export function markDoor(plan, wall, from, to) {
  marking(plan);
  const w = wallOf(plan, wall), [a, b] = [Math.max(0, Math.min(from, to)), Math.min(w.length, Math.max(from, to))];
  if (b - a < 1) throw Error('A door should be at least 1 foot wide.');
  plan.doors.push({ wall, from: round(a), to: round(b) });
}
export function markFixture(plan, kind, box) {
  marking(plan);
  if (!FIXTURES[kind]) throw Error('Unknown fixture.');
  if (box.w < .5 || box.h < .5) throw Error('Mark two opposite corners of the ' + FIXTURES[kind] + '.');
  plan.fixtures.push({ kind, x: round(box.x), y: round(box.y), w: round(box.w), h: round(box.h) });
}
const add = (plan, item) => { item.id = (item.kind === 'outlet' ? 'R' : 'L') + plan.nextId[item.kind]++; plan.items.push(item); return item };
export function markOutlet(plan, wall, along, gfci = null) {
  marking(plan);
  return add(plan, { kind: 'outlet', wall, along: round(along), height_in: null, gfci });
}
export function markLight(plan, x, y) {
  marking(plan);
  if (!inside({ x, y }, plan.outline)) throw Error('That light is outside the room.');
  return add(plan, { kind: 'light', x: round(x), y: round(y), light_type: null });
}
export function confirmPlan(plan) { marking(plan); plan.original = clone(plan.items); return plan }

// ---------- reading an AI's answer ----------
const num = (min, max) => ({ test: v => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max, say: `a number from ${min} to ${max}` });
const text = max => ({ test: v => typeof v === 'string' && v.trim().length > 0 && v.length <= max, say: `text up to ${max} characters` });
const oneOf = list => ({ test: v => list.includes(v), say: 'one of ' + list.join(', ') });
const bool = { test: v => typeof v === 'boolean', say: 'true or false' };
const OUTLET = { wall: { test: v => typeof v === 'string' && /^W\d+$/.test(v), say: 'a wall name such as W1' }, feet_along: num(0, 500), height_in: num(4, 66), gfci: bool };
const LIGHT = { from_left_ft: num(0, 500), from_top_ft: num(0, 500), light_type: oneOf(LIGHT_TYPES) };
const TARGET = { target: { test: v => typeof v === 'string' && /^[RL]\d+$/.test(v), say: 'an item name such as R1 or L1' } };
export const ACTIONS = {
  add_outlet: OUTLET, move_outlet: { ...TARGET, ...OUTLET }, remove_outlet: TARGET,
  add_light: LIGHT, move_light: { ...TARGET, ...LIGHT }, remove_light: TARGET,
  ask_customer: { question: text(800) },
  needs_professional: { who: text(80), question: text(800) }
};
const ALWAYS = { format: oneOf([FORMAT]), session: text(40), plan_version: num(1, 1e6), action: oneOf(Object.keys(ACTIONS)), reason: text(800) };
const OPTIONAL = { still_to_do: text(800) };

// Pull out complete top-level {...} blocks, ignoring any chat around them.
function jsonBlocks(s) {
  const found = []; let depth = 0, from = 0, quoted = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) { if (c === '\\') i++; else if (c === '"') quoted = false; continue }
    if (c === '"' && depth) quoted = true;
    else if (c === '{') { if (!depth++) from = i }
    else if (c === '}' && depth && !--depth) found.push(s.slice(from, i + 1));
  }
  return { found, open: depth > 0 };
}
const refuse = (...reasons) => ({ status: 'refused', reasons });

export function readAnswer(plan, answer) {
  if (typeof answer !== 'string' || !answer.trim()) return refuse('Paste your AI’s answer first.');
  if (answer.length > 20000) return refuse('That answer is too long. It should hold one change.');
  const { found, open } = jsonBlocks(answer);
  if (!found.length) return refuse(open ? 'The answer was cut off. Ask for it again.' : 'No change was found. The answer must include the JSON block described in the prompt.');
  if (found.length > 1) return refuse(`The answer holds ${found.length} changes. Send only one.`);
  let c; try { c = JSON.parse(found[0]) } catch { return refuse('The JSON is not valid.') }
  const reasons = [];
  if (c.format !== FORMAT) reasons.push(`"format" must be "${FORMAT}".`);
  if (c.session !== plan.session) reasons.push('The session key does not match this plan.');
  if (c.plan_version !== plan.version) reasons.push(`It was written for plan version ${JSON.stringify(c.plan_version) ?? 'unknown'}. The plan is now version ${plan.version}.`);
  if (!Object.hasOwn(ACTIONS, c.action)) reasons.push(`"action" must be one of ${Object.keys(ACTIONS).join(', ')}. This trial can only change outlets and ceiling lights.`);
  if (reasons.length) return refuse(...reasons);
  const fields = { ...ALWAYS, ...ACTIONS[c.action] };
  for (const [k, rule] of Object.entries(fields)) if (!Object.hasOwn(c, k)) reasons.push(`"${k}" is missing.`); else if (!rule.test(c[k])) reasons.push(`"${k}" must be ${rule.say}.`);
  for (const k of Object.keys(c)) {
    if (fields[k]) continue;
    if (!OPTIONAL[k]) reasons.push(`"${k}" is not allowed with ${c.action}.`);
    else if (!OPTIONAL[k].test(c[k])) reasons.push(`"${k}" must be ${OPTIONAL[k].say}.`);
  }
  if (reasons.length) return refuse(...reasons);
  if (c.action === 'ask_customer') return { status: 'question', question: c.question, change: c };
  if (c.action === 'needs_professional') return { status: 'professional', who: c.who, question: c.question, change: c };

  const [verb, kind] = c.action.split('_');
  let old = null;
  if (c.target) {
    old = plan.items.find(i => i.id === c.target);
    if (!old) return refuse(`There is no ${c.target} on this plan.`);
    if (old.kind !== kind) return refuse(`${c.target} is ${old.kind === 'outlet' ? 'an outlet' : 'a light'}, so ${c.action} cannot be used on it.`);
  }
  let item = null;
  if (verb !== 'remove') {
    if (kind === 'outlet') {
      const w = wallOf(plan, c.wall);
      if (!w) return refuse(`There is no wall ${c.wall}. The walls are ${plan.walls.map(w => w.id).join(', ')}.`);
      if (c.feet_along > w.length) return refuse(`${c.wall} is ${round(w.length)} ft long, so ${c.feet_along} ft is past its end.`);
      item = { kind, wall: c.wall, along: round(c.feet_along), height_in: c.height_in, gfci: c.gfci };
    } else {
      item = { kind, x: round(c.from_left_ft), y: round(c.from_top_ft), light_type: c.light_type };
      if (!inside(item, plan.outline)) return refuse('That light is outside the room.');
    }
    item.id = old ? old.id : (kind === 'outlet' ? 'R' : 'L') + plan.nextId[kind];
    if (old && same(old, item)) return refuse(`${old.id} is already there. Nothing would change.`);
  }
  const items = plan.items.filter(i => i !== old); if (item) items.push(item);
  const checks = runChecks(plan, items, { verb, kind, item, old });
  return { status: checks.some(k => k.result === 'fail') ? 'blocked' : 'ready', change: c, verb, kind, item, old, checks };
}
const same = (a, b) => a.kind === 'outlet' ? a.wall === b.wall && a.along === b.along && a.height_in === b.height_in && a.gfci === b.gfci : a.x === b.x && a.y === b.y && a.light_type === b.light_type;

// ---------- checks ----------
// Stretches of wall between doors, with how far any point is from an outlet.
export function wallSpaces(plan, items) {
  const total = plan.walls.reduce((s, w) => s + w.length, 0);
  const at = (wall, along) => { const w = wallOf(plan, wall); return w.start + (w.flip ? w.length - along : along) };
  // Outlets above 5 1/2 ft do not count toward the required spacing.
  const outlets = items.filter(i => i.kind === 'outlet' && !(i.height_in > 66)).map(i => at(i.wall, i.along));
  const cuts = plan.doors.map(d => [at(d.wall, d.from), at(d.wall, d.to)].sort((a, b) => a - b)).sort((a, b) => a[0] - b[0]);
  const joined = [];
  for (const c of cuts) { const l = joined.at(-1); if (l && c[0] <= l[1]) l[1] = Math.max(l[1], c[1]); else joined.push([...c]) }
  const measure = (from, length, closed) => {
    const s = outlets.map(o => ((o - from) % total + total) % total).filter(o => closed || o <= length).sort((a, b) => a - b);
    if (!s.length) return { length, worst: Infinity, short: length };
    const gaps = s.slice(1).map((v, i) => (v - s[i]) / 2);
    if (closed) gaps.push((s[0] + total - s.at(-1)) / 2); else gaps.push(s[0], length - s.at(-1));
    // Half-gaps between outlets are uncovered from both sides.
    const ends = closed ? [] : [s[0], length - s.at(-1)], mids = closed ? gaps : gaps.slice(0, -2);
    const short = mids.reduce((t, g) => t + 2 * Math.max(0, g - 6), 0) + ends.reduce((t, g) => t + Math.max(0, g - 6), 0);
    return { length, worst: Math.max(...gaps), short };
  };
  if (!joined.length) return [measure(0, total, true)];
  return joined.map((c, i) => {
    const next = joined[(i + 1) % joined.length], length = ((next[0] - c[1]) % total + total) % total || (joined.length === 1 ? total - (c[1] - c[0]) : 0);
    return measure(c[1], length, false);
  }).filter(r => r.length >= 2);
}
const outletsOf = items => items.filter(i => i.kind === 'outlet');
const TOL = 1 / 24; // half an inch: marks on a 2D plan are no better than this

// A problem the room already had is reported, but only a change that makes it
// worse is refused. Otherwise a room with two faults could never be fixed.
function compare(before, after, good, title, cite, bad) {
  if (after <= TOL) return { result: 'pass', title, detail: good, cite };
  if (after > before + TOL) return { result: 'fail', title, detail: bad, cite };
  return { result: 'existing', title, detail: bad, cite };
}
export function roomChecks(plan, before, after) {
  const out = [], type = plan.room.type, cite = s => CODE + ' ' + s;
  if (LIVING.includes(type)) {
    const short = items => wallSpaces(plan, items).reduce((s, r) => s + r.short, 0), left = short(after);
    out.push(compare(short(before), left, 'No point along the walls is more than 6 ft from an outlet.', 'Outlet spacing', cite('210.52(A)(1)'), `About ${feet(left)} of wall is more than 6 ft from an outlet.`));
  }
  if (type === 'bathroom') {
    const sinks = plan.fixtures.filter(f => f.kind === 'sink');
    const far = items => sinks.filter(f => !outletsOf(items).some(o => toBox(pointOf(plan, o), f) <= 3 + TOL)).length;
    if (!sinks.length) out.push({ result: 'pro', title: 'Outlet near the sink', detail: 'No sink is marked, so the outlet required within 3 ft of it was not checked.', cite: cite('210.52(D)') });
    else out.push(compare(far(before), far(after), 'There is an outlet within 3 ft of each sink.', 'Outlet near the sink', cite('210.52(D)'), 'A sink has no outlet within 3 ft.'));
  }
  const long = Math.max(...plan.outline.map(p => p.x), ...plan.outline.map(p => p.y));
  if (type === 'laundry' || (type === 'hallway' && long >= 10)) {
    const none = items => outletsOf(items).length ? 0 : 1;
    out.push(compare(none(before), none(after), 'There is at least one outlet.', 'Required outlet', cite(type === 'laundry' ? '210.52(F)' : '210.52(H)'), 'This room needs at least one outlet.'));
  }
  const lights = items => items.some(i => i.kind === 'light') ? 0 : 1;
  const strict = ['kitchen', 'bathroom', 'laundry', 'hallway'].includes(type), lc = cite(type === 'hallway' ? '210.70(A)(2)' : '210.70(A)(1)');
  if (!strict && lights(after)) out.push({ result: 'pro', title: 'Room lighting', detail: 'No ceiling light is marked. A switched outlet may serve instead. An electrician must confirm.', cite: lc });
  else out.push(compare(lights(before), lights(after), 'There is at least one ceiling light.', 'Room lighting', lc, 'This room needs at least one light.'));
  return out;
}
export const auditRoom = plan => roomChecks(plan, plan.items, plan.items);

function runChecks(plan, items, { verb, kind, item, old }) {
  const out = [], type = plan.room.type, cite = s => CODE + ' ' + s;
  const pass = (title, detail, c) => out.push({ result: 'pass', title, detail, cite: c });
  const fail = (title, detail, c) => out.push({ result: 'fail', title, detail, cite: c });
  const pro = (title, detail, c) => out.push({ result: 'pro', title, detail, cite: c });
  if (item) {
    const p = pointOf(plan, item), wet = plan.fixtures.filter(f => WET.includes(f.kind));
    const near = wet.map(f => ({ f, d: toBox(p, f) })).sort((a, b) => a.d - b.d)[0];
    if (items.some(i => i !== item && i.kind === kind && dist(pointOf(plan, i), p) < 1)) fail('Position', `There is already ${kind === 'outlet' ? 'an outlet' : 'a light'} within 1 ft of that spot.`);
    if (kind === 'outlet') {
      const w = wallOf(plan, item.wall), door = plan.doors.find(d => d.wall === item.wall && item.along > d.from - .25 && item.along < d.to + .25);
      if (door) fail('Position', 'That spot is in or against a doorway.');
      else if (item.along < .25 || item.along > w.length - .25) fail('Position', 'That spot is too close to the corner.');
      else pass('Position', 'It is on a wall and clear of the marked doors and corners.');
      if (near && near.d <= TOL) fail('Tub and shower', `That spot is inside the ${FIXTURES[near.f.kind]}.`, cite('406.9(C)'));
      else if (near && near.d < 3) fail('Tub and shower', `It is ${feet(near.d)} from the ${FIXTURES[near.f.kind]}. Outlets must be at least 3 ft away. Small bathrooms have a narrow exception that only an electrician should apply.`, cite('406.9(C)'));
      else if (near) pass('Tub and shower', `It is ${feet(near.d)} from the ${FIXTURES[near.f.kind]}.`, cite('406.9(C)'));
      else if (type === 'bathroom') pro('Tub and shower', 'No tub or shower is marked. Outlets must be at least 3 ft from one.', cite('406.9(C)'));
      const water = plan.fixtures.find(f => toBox(p, f) <= 6 + TOL), wetRoom = ['bathroom', 'kitchen', 'laundry'].includes(type);
      if (wetRoom || water) {
        const why = wetRoom ? `in a ${ROOM_TYPES[type].toLowerCase()}` : `within 6 ft of a ${FIXTURES[water.kind]}`;
        if (item.gfci) pass('Shock protection', `It is ${why} and calls for GFCI protection.`, cite('210.8(A)'));
        else fail('Shock protection', `It is ${why}, so "gfci" must be true.`, cite('210.8(A)'));
      }
      pro('Outlet type', 'Use a tamper-resistant outlet.', cite('406.12'));
      if (type === 'kitchen') pro('Countertops', 'Counters are not measured in this trial. Countertop outlet spacing was not checked.', cite('210.52(C)'));
    } else {
      const edge = Math.min(...plan.walls.map(w => nearestOnSegment(p, w.a, w.b).distance));
      if (edge < .5) fail('Position', 'The light is less than 6 in from a wall.'); else pass('Position', 'It is inside the room and clear of the walls.');
      const hanging = ['pendant', 'track', 'ceiling_fan'].includes(item.light_type);
      if (near && hanging && near.d < 3) fail('Tub and shower', `A ${item.light_type.replace('_', ' ')} cannot go within 3 ft of a ${FIXTURES[near.f.kind]} unless it is more than 8 ft above it. Heights are not on a 2D plan.`, cite('410.10(D)'));
      else if (near && near.d <= TOL) pro('Tub and shower', `It is over the ${FIXTURES[near.f.kind]}. The light must be rated for damp or wet locations.`, cite('410.10(D)'));
      else if (near) pass('Tub and shower', `This type of light is allowed here, ${feet(near.d)} from the ${FIXTURES[near.f.kind]}.`, cite('410.10(D)'));
      else if (type === 'bathroom') pro('Tub and shower', 'No tub or shower is marked, so its light clearance was not checked.', cite('410.10(D)'));
      if (item.light_type === 'ceiling_fan') pro('Fan support', 'The ceiling box must be made to hold a fan.', cite('314.27(C)'));
      pro('Wall switch', 'Switches are not marked in this trial. Confirm how this light is switched.', cite('210.70(A)'));
    }
    pro('Circuit', 'A plan does not show which circuit is nearby or whether it has room. ' + (type === 'bathroom' && kind === 'outlet' ? 'Bathroom outlets have their own 20-amp circuit rules.' : 'An electrician must confirm.'), type === 'bathroom' && kind === 'outlet' ? cite('210.11(C)(3)') : undefined);
    if (type !== 'bathroom') pro('Fire protection', 'New or extended wiring in this room usually needs AFCI protection.', cite('210.12'));
    pro('Inside the wall or ceiling', 'Framing, pipes and wires are not on a 2D plan. Check before cutting.');
  }
  // A move keeps only what its kind can affect; the other kind is untouched.
  out.push(...roomChecks(plan, plan.items, items).filter(c => (c.title === 'Room lighting') === (kind === 'light')));
  if (old) pro('Old location', 'Any wires left behind must end in a covered box that can still be reached.', cite('314.29'));
  return out;
}

// ---------- what only the person on the site can do ----------
export function approve(plan, proposal, request = '') {
  // Read the answer again against the live plan instead of trusting the caller.
  const p = readAnswer(plan, JSON.stringify(proposal.change));
  if (p.status !== 'ready') throw Error('This change can no longer be approved.');
  const next = clone(plan);
  next.history.push({ from: plan.version, to: plan.version + 1, request, change: p.change, before: p.old, after: p.item, checks: p.checks, itemsBefore: clone(plan.items), undone: false });
  next.items = next.items.filter(i => i.id !== p.old?.id); if (p.item) next.items.push(clone(p.item));
  if (p.verb === 'add') next.nextId[p.kind]++;
  next.version++; next.stillToDo = p.change.still_to_do || '';
  return next;
}
export function undo(plan) {
  const next = clone(plan), last = next.history.findLast(h => !h.undone);
  if (!last) return plan;
  // The version still goes up, so an old answer can never match again.
  last.undone = true; next.items = last.itemsBefore; next.version++; next.stillToDo = '';
  return next;
}
export const activeChanges = plan => plan.history.filter(h => !h.undone);
export function describeChange(plan, h) {
  const what = h.change.action.endsWith('outlet') ? 'outlet' : 'light', kind = i => i.kind === 'light' && i.light_type ? i.light_type.replace('_', ' ') + ' ' : i.kind === 'outlet' && i.gfci ? 'GFCI ' : '';
  const high = i => i.kind === 'outlet' && i.height_in ? `, ${i.height_in} in above the floor` : '';
  if (!h.after) return `Remove ${what} ${h.before.id}: ${describeItem(plan, h.before)}.`;
  if (!h.before) return `Add ${kind(h.after)}${what} ${h.after.id}: ${describeItem(plan, h.after)}${high(h.after)}.`;
  if (dist(pointOf(plan, h.before), pointOf(plan, h.after)) < TOL) return `Change ${what} ${h.after.id} where it is${kind(h.after) ? ` (${kind(h.after).trim()})` : ''}${high(h.after)}: ${describeItem(plan, h.after)}.`;
  return `Move ${what} ${h.after.id} from ${describeItem(plan, h.before)} to ${describeItem(plan, h.after)}${high(h.after)}${kind(h.after) ? ` (${kind(h.after).trim()})` : ''}.`;
}

// Requests that must never be turned into an outlet or light edit.
export function stopFor(request) {
  const t = request.toLowerCase();
  // "Move the outlet to the left wall" is fine; "move the left wall" is not.
  if (/\b(remov\w*|mov(?:e|es|ing)|cut\w*|open\w*|knock\w*|tear\w*|demolish\w*|delet\w*|take|taking)\s+(?:(?!(?:outlets?|receptacles?|plugs?|lights?|fixtures?|switch\w*|to|on|onto|from|off|it|one|[rl]\d+)\b)[\w-]+\s+){0,4}(walls?|beams?|joists?|columns?|headers?|studs?)\b/.test(t))
    return { who: 'Structural engineer', why: 'This changes a wall or framing. A structural engineer has to look at it first.' };
  if (/\bgas (line|pipe|stove|range|leak)/.test(t)) return { who: 'Licensed gas fitter', why: 'This involves gas. A licensed professional has to handle it.' };
  if (/\b(main|breaker|service|electrical) panel|service upgrade|\b(40|50|60|100|200)[- ]?amp\b/.test(t)) return { who: 'Licensed electrician', why: 'Panels and high-power circuits are outside this trial. An electrician has to size them.' };
  return null;
}

// ---------- the prompt ----------
export function planFacts(plan) {
  return {
    room: plan.room.name || ROOM_TYPES[plan.room.type], room_type: plan.room.type, plan_version: plan.version,
    walls: plan.walls.map(w => ({ id: w.id, side: w.side, length_ft: round(w.length), feet_along_is_measured_from: w.measuredFrom + ' end' })),
    corners_ft: plan.outline.map(p => [round(p.x), round(p.y)]),
    doors: plan.doors.map(d => ({ wall: d.wall, from_ft: d.from, to_ft: d.to })),
    fixtures: plan.fixtures.map(f => ({ kind: f.kind, left_ft: f.x, top_ft: f.y, width_ft: f.w, depth_ft: f.h })),
    outlets: plan.items.filter(i => i.kind === 'outlet').map(i => ({ id: i.id, wall: i.wall, feet_along: i.along, height_in: i.height_in ?? 'unknown', gfci: i.gfci ?? 'unknown' })),
    lights: plan.items.filter(i => i.kind === 'light').map(i => ({ id: i.id, from_left_ft: i.x, from_top_ft: i.y, light_type: i.light_type ?? 'unknown' })),
    unknown: ['switches', 'circuits and panel capacity', 'framing, pipes and wires inside walls', 'ceiling height', 'furniture', 'countertops'],
    room_checks_now: auditRoom(plan).map(c => `${c.title}: ${c.result === 'pass' ? 'ok' : c.detail} (${c.cite})`)
  };
}
// Settled by the site so that a homeowner is never asked about them.
function defaults(plan) {
  const wet = ['bathroom', 'kitchen', 'laundry'].includes(plan.room.type);
  return (wet ? '"gfci" is always true in this room.' : '"gfci" is true within 6 ft of a sink, bathtub or shower and for any outlet that already has it, otherwise false.') +
    ' "height_in" is 18, or 42 next to a sink, unless the customer gives a height or the outlet being moved already has one. "light_type" is "recessed" unless the customer names another kind.';
}
export function makePrompt(plan, request, refusal = null) {
  const base = { format: FORMAT, session: plan.session, plan_version: plan.version };
  const ex = o => JSON.stringify({ ...base, ...o });
  return [
    'You are helping a customer change the electrical plan of one room in a home. Plan Tooling checks every answer, and the customer approves it on the site. You propose; you never approve.',
    '',
    'CUSTOMER’S REQUEST', request.trim(),
    ...(plan.notes.length ? ['', 'CUSTOMER’S ANSWERS', ...plan.notes.map(n => `${n.question} → ${n.answer}`)] : []),
    ...(refusal?.length ? ['', 'YOUR LAST ANSWER WAS REFUSED. FIX THIS:', ...refusal.map(r => '- ' + r)] : []),
    '',
    'THE PLAN (feet; x runs right from the left edge of the room, y runs down from the top)', '{\n' + Object.entries(planFacts(plan)).map(([k, v]) => ` ${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(',\n') + '\n}',
    '',
    'RULES',
    '1. Answer with exactly ONE JSON object holding ONE change. Never send a list or two objects.',
    '2. If the request needs more than one change, send only the first and describe the rest in "still_to_do".',
    '3. Do only what was asked. Do not add improvements.',
    '4. The customer sees your exact spot on the plan before approving it. If they give a rough place ("halfway along", "either side of"), pick a sensible exact spot and say why. Use ask_customer only when you cannot tell which item, wall or side they mean.',
    '   Never ask the customer about technical details. Use these instead: ' + defaults(plan),
    '5. You can only change outlets and ceiling lights. For walls, panels, circuits, plumbing, gas or anything else, use needs_professional.',
    '6. Do not say the plan meets code. The site runs the checks and a licensed professional decides.',
    '7. Copy "format", "session" and "plan_version" exactly. Use no fields beyond those shown. Keep every text short: one or two sentences.',
    '',
    'THE ONLY ACTIONS (example values)',
    ex({ action: 'add_outlet', wall: plan.walls[0].id, feet_along: 4, height_in: 18, gfci: false, reason: 'Why this helps the customer' }),
    ex({ action: 'move_outlet', target: 'R1', wall: plan.walls[0].id, feet_along: 4, height_in: 18, gfci: false, reason: '…' }),
    ex({ action: 'remove_outlet', target: 'R1', reason: '…' }),
    ex({ action: 'add_light', from_left_ft: 4, from_top_ft: 4, light_type: 'recessed', reason: '…' }),
    ex({ action: 'move_light', target: 'L1', from_left_ft: 4, from_top_ft: 4, light_type: 'surface', reason: '…' }),
    ex({ action: 'remove_light', target: 'L1', reason: '…' }),
    ex({ action: 'ask_customer', question: 'One short question', reason: '…' }),
    ex({ action: 'needs_professional', who: 'Licensed electrician', question: 'What they need to decide', reason: '…' }),
    `light_type is one of: ${LIGHT_TYPES.join(', ')}. height_in is 4 to 66. Any action may also carry "still_to_do".`
  ].join('\n');
}
