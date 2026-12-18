// node trial/tests.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as P from './plan.mjs';

const box = (w, d) => [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: d }, { x: 0, y: d }];
function bedroom() {
  const p = P.startPlan({ name: 'Bedroom 2', type: 'bedroom', outline: box(12, 12) });
  P.markDoor(p, 'W3', 2, 5); // bottom wall
  for (const [w, a] of [['W1', 6], ['W2', 6], ['W3', 8], ['W4', 6]]) P.markOutlet(p, w, a);
  P.markLight(p, 6, 6); return P.confirmPlan(p);
}
function bathroom() {
  const p = P.startPlan({ type: 'bathroom', outline: box(10, 8) });
  P.markDoor(p, 'W3', 1, 3.5); P.markFixture(p, 'shower', { x: 7, y: 0, w: 3, h: 5 }); P.markFixture(p, 'sink', { x: 1, y: 0, w: 2, h: 1.8 });
  P.markOutlet(p, 'W1', 3.5, true); P.markLight(p, 4, 4); return P.confirmPlan(p);
}
const say = (p, o) => ({ format: P.FORMAT, session: p.session, plan_version: p.version, reason: 'test', ...o });
const read = (p, o) => P.readAnswer(p, JSON.stringify(say(p, o)));
const outlet = (o = {}) => ({ action: 'add_outlet', wall: 'W1', feet_along: 2, height_in: 18, gfci: false, ...o });
const light = (o = {}) => ({ action: 'add_light', from_left_ft: 3, from_top_ft: 3, light_type: 'recessed', ...o });
const result = (r, title) => r.checks.filter(c => c.title === title).map(c => c.result).join();

test('feet are read and written', () => {
  for (const [t, n] of [['12', 12], ['12.5', 12.5], ["12'", 12], ["12'6\"", 12.5], ["12'-6\"", 12.5], ['12 ft 6 in', 12.5], ['30"', 2.5], ['12’ 6”', 12.5]]) assert.equal(P.parseFeet(t), n, t);
  for (const t of ['', 'abc', '-4', "12'14\"", '12x14']) assert.equal(P.parseFeet(t), null, t);
  assert.equal(P.feet(11.999), "12'-0\"");
});
test('a counter-clockwise outline gives the same walls', () => {
  const a = P.startPlan({ type: 'bedroom', outline: box(12, 10) }), b = P.startPlan({ type: 'bedroom', outline: box(12, 10).reverse() });
  assert.deepEqual(a.walls, b.walls); assert.deepEqual(a.walls.map(w => w.side), ['top', 'right', 'bottom', 'left']);
  assert.deepEqual(P.pointOnWall(a.walls[2], 2), { x: 2, y: 10 }); assert.deepEqual(P.pointOnWall(a.walls[3], 2), { x: 0, y: 2 });
});
test('bad outlines are refused', () => {
  assert.throws(() => P.startPlan({ type: 'bedroom', outline: [{ x: 0, y: 0 }, { x: 9, y: 9 }, { x: 9, y: 0 }, { x: 0, y: 9 }] }), /crosses/);
  assert.throws(() => P.startPlan({ type: 'bedroom', outline: box(1, 1) }), /too small/);
});
test('a good change is ready, and only approving it changes the plan', () => {
  const p = bedroom(), r = read(p, outlet()); assert.equal(r.status, 'ready'); assert.equal(p.items.length, 5);
  const n = P.approve(p, r, 'please'); assert.equal(n.version, 2); assert.equal(n.items.length, 6); assert.equal(p.items.length, 5); assert.equal(n.items.at(-1).id, 'R5');
});
test('a change is read from inside chat text and code fences', () => {
  const p = bedroom(), j = JSON.stringify(say(p, outlet({ reason: 'near the "desk" {left}' })), null, 2);
  assert.equal(P.readAnswer(p, 'Sure!\n```json\n' + j + '\n```\nAnything else?').status, 'ready');
});
test('more than one change is refused', () => {
  const p = bedroom(), j = JSON.stringify(say(p, outlet()));
  assert.match(P.readAnswer(p, j + '\n' + j).reasons[0], /holds 2 changes/);
  assert.match(P.readAnswer(p, '[' + j + ',' + j + ']').reasons[0], /holds 2 changes/);
  assert.equal(read(p, { changes: [outlet(), outlet()] }).status, 'refused');
  assert.equal(read(p, outlet({ also: outlet() })).status, 'refused');
  assert.equal(read(p, outlet({ count: 24 })).status, 'refused');
});
test('wrong key, old version and self-approval are refused', () => {
  const p = bedroom();
  assert.match(read(p, outlet({ session: 'PT-AAAA-BBBB-CCCC' })).reasons[0], /session key/);
  const ok = read(p, outlet()), n = P.approve(p, ok);
  assert.match(P.readAnswer(n, JSON.stringify(ok.change)).reasons[0], /now version 2/); assert.throws(() => P.approve(n, ok));
  assert.match(read(p, outlet({ approved: true })).reasons[0], /not allowed/);
});
test('made-up actions, items, walls and values are refused', () => {
  const p = bedroom();
  for (const o of [{ action: 'remove_wall', target: 'W1' }, { action: 'toString' }, { action: 'remove_outlet', target: 'R99' }, { action: 'remove_light', target: 'R1' }, outlet({ wall: 'W9' }), outlet({ feet_along: 40 }), outlet({ feet_along: '2' }), outlet({ feet_along: -1 }), outlet({ height_in: 90 }), outlet({ gfci: 'yes' }), light({ from_left_ft: 30 }), light({ light_type: 'chandelier' }), outlet({ reason: undefined })]) assert.equal(read(p, o).status, 'refused', JSON.stringify(o));
  for (const t of ['', 'I added the outlet for you!', '{"format":', '{format: nope}']) assert.equal(P.readAnswer(p, t).status, 'refused', t);
});
test('outlet in the shower, or within 3 ft of it, is blocked', () => {
  const p = bathroom();
  for (const at of [8, 7, 4.5]) { const r = read(p, outlet({ feet_along: at, gfci: true })); assert.equal(r.status, 'blocked', at); assert.equal(result(r, 'Tub and shower'), 'fail') }
  assert.equal(read(p, outlet({ wall: 'W4', feet_along: 4, gfci: true })).status, 'ready');
  assert.throws(() => P.approve(p, read(p, outlet({ feet_along: 8, gfci: true }))));
});
test('GFCI is required in wet rooms and near sinks', () => {
  assert.equal(result(read(bathroom(), outlet({ wall: 'W4', feet_along: 4 })), 'Shock protection'), 'fail');
  const p = P.startPlan({ type: 'bedroom', outline: box(14, 14) }); P.markFixture(p, 'sink', { x: 0, y: 0, w: 2, h: 2 }); P.confirmPlan(p);
  assert.equal(result(read(p, outlet({ feet_along: 7 })), 'Shock protection'), 'fail'); assert.equal(result(read(p, outlet({ feet_along: 12 })), 'Shock protection'), '');
});
test('doorways, corners and duplicates are blocked', () => {
  const p = bedroom();
  for (const o of [outlet({ wall: 'W3', feet_along: 3 }), outlet({ feet_along: 0 }), outlet({ feet_along: 6.5 }), light({ from_left_ft: 6, from_top_ft: 6.5 }), light({ from_left_ft: .2 })]) assert.equal(read(p, o).status, 'blocked', JSON.stringify(o));
});
test('lights near a shower depend on their type', () => {
  const p = bathroom();
  assert.equal(read(p, light({ from_left_ft: 5, from_top_ft: 2, light_type: 'pendant' })).status, 'blocked');
  const r = read(p, light({ from_left_ft: 8.5, from_top_ft: 2 })); assert.equal(r.status, 'ready'); assert.equal(result(r, 'Tub and shower'), 'pro');
});
test('required outlets and lights cannot be removed', () => {
  assert.equal(result(read(bathroom(), { action: 'remove_outlet', target: 'R1' }), 'Outlet near the sink'), 'fail');
  assert.equal(result(read(bathroom(), { action: 'remove_light', target: 'L1' }), 'Room lighting'), 'fail');
  assert.equal(result(read(bedroom(), { action: 'remove_light', target: 'L1' }), 'Room lighting'), 'pro');
  assert.equal(result(read(bedroom(), { action: 'remove_outlet', target: 'R1' }), 'Outlet spacing'), 'fail');
});
test('a room that already falls short can be improved but not made worse', () => {
  const p = P.startPlan({ type: 'bedroom', outline: box(20, 20) }); P.markOutlet(p, 'W1', 10); P.markOutlet(p, 'W2', 10); P.confirmPlan(p);
  assert.equal(result(read(p, outlet({ wall: 'W3', feet_along: 10 })), 'Outlet spacing'), 'existing');
  assert.equal(read(p, { action: 'remove_outlet', target: 'R1' }).status, 'blocked');
  assert.equal(P.auditRoom(p)[0].result, 'existing'); assert.equal(P.auditRoom(bedroom())[0].result, 'existing');
  const ok = P.startPlan({ type: 'bedroom', outline: box(12, 12) }); for (const w of ['W1', 'W2', 'W3', 'W4']) P.markOutlet(ok, w, 6); assert.equal(P.auditRoom(ok)[0].result, 'pass');
});
test('undo restores the items but never reuses a version or a name', () => {
  const p = bedroom(), a = read(p, outlet()), n = P.undo(P.approve(p, a));
  assert.deepEqual(n.items, p.items); assert.equal(n.version, 3); assert.equal(P.readAnswer(n, JSON.stringify(a.change)).status, 'refused');
  assert.equal(P.approve(n, read(n, outlet())).items.at(-1).id, 'R6'); assert.equal(P.undo(n), n);
});
test('a saved plan works the same after it is opened again', () => {
  const p = bedroom(), a = read(p, outlet()), back = structuredClone(JSON.parse(JSON.stringify(P.approve(p, a, 'please'))));
  assert.equal(P.readAnswer(back, JSON.stringify(a.change)).status, 'refused');
  const n = P.approve(back, read(back, outlet({ wall: 'W4', feet_along: 2 }))); assert.equal(n.version, 3); assert.equal(n.items.at(-1).id, 'R6');
  assert.deepEqual(P.undo(P.undo(n)).items, p.items); assert.deepEqual(P.auditRoom(back), P.auditRoom(P.approve(p, a)));
});
test('questions and professional work never change the plan', () => {
  const p = bedroom();
  assert.equal(read(p, { action: 'ask_customer', question: 'Which wall?' }).status, 'question');
  assert.equal(read(p, { action: 'needs_professional', who: 'Electrician', question: 'Panel size' }).status, 'professional');
  assert.throws(() => P.approve(p, read(p, { action: 'ask_customer', question: 'Which wall?' })));
});
test('a wordy but sensible answer is accepted, an endless one is not', () => {
  const p = bathroom(), ask = n => read(p, { action: 'needs_professional', who: 'Licensed electrician', question: 'Can an outlet go here?', reason: 'x'.repeat(n) }).status;
  assert.equal(ask(500), 'professional'); assert.equal(ask(5000), 'refused');
});
test('structural, gas and panel requests stop; normal ones do not', () => {
  for (const t of ['Remove the bearing wall and add a 40 amp circuit for a range', 'take down the wall by the kitchen', 'move the left wall 2 feet', 'knock out the load-bearing wall', 'add a gas line', 'upgrade the breaker panel', 'Cut the joist']) assert.ok(P.stopFor(t), t);
  for (const t of ['Move the outlet to the left wall', 'Move outlet to left wall', 'Remove the light near the wall', 'Add an outlet on the bearing wall', 'move R1 down the wall', 'Add two lights', 'Take the outlet off that wall', 'Put a light over the column']) assert.equal(P.stopFor(t), null, t);
});
test('every example in the prompt is understood', () => {
  const p = bedroom(), t = P.makePrompt(p, 'Add an outlet', ['Too close']);
  const lines = t.split('\n').filter(l => l.startsWith('{"format"')); assert.equal(lines.length, 8);
  for (const l of lines) assert.notEqual(P.readAnswer(p, l).status, 'refused', l);
  assert.ok(t.includes(p.session) && t.includes('- Too close'));
});

// The drawing engine already on the site has its own outlet-spacing rule that the
// page never calls. Use it as a second opinion on ours, over many random rooms.
test('outlet spacing agrees with the drawing engine', () => {
  let s = fs.readFileSync(new URL('../room-engine.js', import.meta.url), 'utf8');
  const at = s.lastIndexOf('globalThis.onmessage=async'); assert.ok(at > 0 && s.includes('"proposeRoom"') && s.includes('function vWn(') && s.includes('function BPt('), 'room-engine.js changed; update this test');
  (0, eval)(s.slice(0, at) + 'globalThis.__engine={propose:vWn,rules:BPt};' + s.slice(at)); delete globalThis.onmessage;
  const mm = n => n * 304.8, rules = globalThis.__engine.rules({ edition: '2023' });
  let seed = 7; const rnd = (a, b) => { seed = seed * 16807 % 2147483647; return a + (b - a) * seed / 2147483647 };
  let failed = 0, passed = 0;
  for (let n = 0; n < 2000; n++) {
    const w = rnd(8, 24), d = rnd(8, 24), cx = rnd(3, w - 3), cy = rnd(3, d - 3);
    const p = P.startPlan({ type: 'bedroom', outline: n % 2 ? box(w, d) : [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: cy }, { x: cx, y: cy }, { x: cx, y: d }, { x: 0, y: d }] });
    const total = p.walls.reduce((t, x) => t + x.length, 0);
    for (let k = Math.floor(rnd(0, 3)); k > 0; k--) { const i = Math.floor(rnd(0, p.walls.length)), x = p.walls[i]; if (!p.doors.some(q => q.wall === x.id)) { const a = rnd(0, x.length - 2.5); P.markDoor(p, x.id, a, a + 2.5) } }
    for (let k = Math.floor(rnd(0, 26)); k > 0; k--) { const i = Math.floor(rnd(0, p.walls.length)), x = p.walls[i], a = rnd(0, x.length); if (!p.doors.some(q => q.wall === x.id && a > q.from - .1 && a < q.to + .1)) P.markOutlet(p, x.id, a) }
    const s = (id, a) => { const x = P.wallOf(p, id); return mm(x.start + (x.flip ? x.length - a : a)) };
    const e = globalThis.__engine.propose({ id: 'r', name: 'Bedroom', number: '', outline: p.outline.map(q => ({ x: mm(q.x), y: mm(q.y) })), openings: p.doors.map(q => { const v = [s(q.wall, q.from), s(q.wall, q.to)].sort((a, b) => a - b); return { kind: 'door', from: v[0], to: v[1] } }), counters: [], fixtures: [], existing: p.items.map(i => { const q = P.pointOf(p, i); return { position: { x: mm(q.x), y: mm(q.y) } } }) }, { mode: 'code', rules, devices: { wall: 'builtin:duplex-receptacle@1' } });
    const mine = P.wallSpaces(p, p.items), theirs = e.runs;
    assert.equal(mine.length, theirs.length, 'room ' + n + ': number of wall spaces');
    const a = mine.map(r => r.worst).sort((x, y) => x - y), b = theirs.map(r => r.worstBeforeMm === null || !Number.isFinite(r.worstBeforeMm) ? Infinity : r.worstBeforeMm / 304.8).sort((x, y) => x - y);
    a.forEach((v, i) => assert.ok(v === b[i] || Math.abs(v - b[i]) < .05, `room ${n} of ${total.toFixed(1)} ft: ours ${v}, engine ${b[i]}`));
    mine.some(r => r.worst > 6) ? failed++ : passed++;
  }
  assert.ok(failed > 200 && passed > 200, `both outcomes covered: ${failed} short, ${passed} fine`);
});
