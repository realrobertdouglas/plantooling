// node lines/reference/tests.mjs
// Made-up pages and fixtures only: real customer plans never go in this repo.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { findSymbols, centerOnInk, mergeMatches, toGray } from './find-symbols.mjs';
import { checkCircuits } from './check-circuits.mjs';
import { drawCircuits } from './draw-circuits.mjs';

// ---- a made-up page
const blank = (width, height) => ({ gray: new Uint8ClampedArray(width * height).fill(255), width, height });
const ink = (p, x, y) => { x = Math.round(x); y = Math.round(y); if (x >= 0 && y >= 0 && x < p.width && y < p.height) p.gray[y * p.width + x] = 0; };
// An outlet-like symbol: a ring, two short bars through it and a stub toward its
// wall. turn = quarter turns clockwise.
function outlet(p, cx, cy, turn = 0) {
  const put = (dx, dy) => { for (let t = 0; t < turn; t++) [dx, dy] = [-dy, dx]; ink(p, cx + dx, cy + dy); };
  for (let a = 0; a < 360; a += 2) put(Math.round(5 * Math.cos(a * Math.PI / 180)), Math.round(5 * Math.sin(a * Math.PI / 180)));
  for (let d = -3; d <= 3; d++) { put(-2, d); put(2, d); }
  for (let d = 6; d <= 9; d++) for (let w = -2; w <= 2; w++) put(w, -d);
}
function ring(p, cx, cy, r) { for (let a = 0; a < 360; a += 2) ink(p, cx + r * Math.cos(a * Math.PI / 180), cy + r * Math.sin(a * Math.PI / 180)); }
const OUTLETS = [[40, 40, 0], [120, 40, 1], [200, 40, 2], [280, 40, 3], [60, 130, 0], [170, 140, 2]];
function plan() {
  const p = blank(320, 240);
  for (const [x, y, t] of OUTLETS) outlet(p, x, y, t);
  ring(p, 250, 130, 6); ring(p, 100, 190, 4);                         // lights, not outlets
  for (let x = 10; x < 310; x++) for (let w = 0; w < 3; w++) ink(p, x, 215 + w); // a wall
  for (let x = 270; x < 290; x++) for (let y = 170; y < 190; y++) ink(p, x, y);   // a solid block
  return p;
}
const near = (m, x, y, d = 1) => Math.hypot(m.x - x, m.y - y) <= d;

test('one click finds every copy, turned or not, and nothing else', () => {
  const p = plan(), { matches, tooMany } = findSymbols(p, { x: 40, y: 40 }, { radius: 9 });
  assert.equal(tooMany, false);
  assert.equal(matches.length, OUTLETS.length, JSON.stringify(matches));
  for (const [x, y] of OUTLETS) assert.ok(matches.some(m => near(m, x, y)), `missed the outlet at ${x},${y}`);
});
test('without turning, only the copies facing the same way are found', () => {
  const { matches } = findSymbols(plan(), { x: 40, y: 40 }, { radius: 9, rotations: false });
  assert.deepEqual(matches.map(m => [m.x, m.y]).sort((a, b) => a[0] - b[0]), [[40, 40], [60, 130]]);
});
test('a click a few pixels off is moved back to the middle of the symbol', () => {
  const p = plan(), c = centerOnInk(p, { x: 44, y: 44 }, { radius: 9 });
  assert.ok(near(c, 40, 38, 1), JSON.stringify(c)); // the stub pulls the middle of the ink up a little
  assert.equal(findSymbols(p, c, { radius: 9 }).matches.length, OUTLETS.length);
});
test('a blank click says so; a click at the edge does not crash', () => {
  const p = plan();
  assert.throws(() => findSymbols(p, { x: 150, y: 95 }, { radius: 9 }), /blank/);
  const edge = blank(60, 60); outlet(edge, 6, 30, 1);
  assert.equal(findSymbols(edge, { x: 6, y: 30 }, { radius: 9 }).template.x, 9);
  assert.throws(() => findSymbols(p, { x: 40 }, {}), /x and y/);
});
test('too many finds are cut off and flagged', () => {
  const r = findSymbols(plan(), { x: 40, y: 40 }, { radius: 9, limit: 3 });
  assert.equal(r.matches.length, 3); assert.equal(r.tooMany, true);
  assert.ok(r.matches[0].score >= r.matches[2].score);
});
test('finds from two clicks merge without doubles', () => {
  const a = [{ x: 10, y: 10, score: 0.9 }, { x: 50, y: 50, score: 0.8 }], b = [{ x: 12, y: 11, score: 0.95 }, { x: 90, y: 90, score: 0.7 }];
  assert.deepEqual(mergeMatches([a, b], 8).map(m => [m.x, m.y]), [[12, 11], [50, 50], [90, 90]]);
});
test('canvas pixels turn into gray, with see-through as paper', () => {
  assert.deepEqual([...toGray(new Uint8ClampedArray([0, 0, 0, 255, 255, 255, 255, 255, 0, 0, 0, 0]), 3, 1)], [0, 255, 255]);
});

// ---- a made-up answer
const FIX = [
  { id: 'R1', kind: 'outlet', x: 10, y: 10 }, { id: 'R2', kind: 'outlet', x: 60, y: 10 }, { id: 'R3', kind: 'outlet', x: 110, y: 10 },
  { id: 'L1', kind: 'round_light', x: 50, y: 60 }, { id: 'F1', kind: 'fan', x: 100, y: 60 }, { id: 'L2', kind: 'round_light', x: 150, y: 60, tags: ['sensor'] },
  { id: 'D1', kind: 'smoke', x: 30, y: 90 }, { id: 'D2', kind: 'smoke', x: 130, y: 90 }, { id: 'S1', kind: 'switch', x: 5, y: 60 },
];
const good = () => ({
  circuits: [
    { name: 'Bedroom <1> outlets', type: 'outlets', amps: 20, volts: 120, ids: ['R1', 'R2', 'R3'] },
    { name: 'Bedroom lights', type: 'lights', amps: 15, volts: 120, ids: ['L1', 'F1', 'L2'] },
    { name: 'Smoke detectors', type: 'smoke', amps: 15, volts: 120, ids: ['D1', 'D2'] },
  ],
  switches: [{ id: 'S1', controls: ['L1', 'F1'] }], questions: ['Where is the panel?'], check: [], assumptions: [],
});

test('a complete answer passes', () => assert.deepEqual(checkCircuits(FIX, good()), { problems: [], warnings: [] }));
test('missing, doubled, made-up and misplaced fixtures are problems', () => {
  const a = good();
  a.circuits[0].ids = ['R1', 'R2', 'R9'];           // R3 missing, R9 made up
  a.circuits[2].ids.push('F1');                       // a fan on two circuits, one of them for smoke detectors
  a.circuits[1].ids.push('S1');                       // a switch on a circuit's list
  const { problems } = checkCircuits(FIX, a);
  for (const want of [/R9, which is not on the plan/, /Outlet R3 is on no circuit/, /Fan F1 is on circuits 2 and 3/, /smoke detector circuit but has Fan F1/, /Switch S1, which does not belong/]) {
    assert.ok(problems.some(p => want.test(p)), `${want} in ${JSON.stringify(problems)}`);
  }
});
test('too many outlets on one circuit is a problem; the limit can change', () => {
  const fx = Array.from({ length: 11 }, (_, i) => ({ id: 'R' + i, kind: 'outlet', x: i * 10, y: 0 }));
  const a = { circuits: [{ name: 'All', type: 'outlets', amps: 20, volts: 120, ids: fx.map(f => f.id) }], switches: [], questions: [], check: [] };
  assert.match(checkCircuits(fx, a).problems.join(), /11 outlets; the most allowed is 10/);
  assert.deepEqual(checkCircuits(fx, a, { maxOutletsPerCircuit: 12 }).problems, []);
});
test('unswitched lights, odd breakers and split smoke detectors are warnings', () => {
  const a = good();
  a.switches = [{ id: 'S1', controls: ['L1'] }];      // F1 now has no switch; L2 is a sensor light
  a.circuits[0].amps = 15;
  a.circuits[2].ids = ['D1']; a.circuits.push({ name: 'Smoke 2', type: 'smoke', amps: 15, volts: 120, ids: ['D2'] });
  const { problems, warnings } = checkCircuits(FIX, a);
  assert.deepEqual(problems, []);
  assert.match(warnings.join('\n'), /1 light or fan has no switch: F1\./);
  assert.match(warnings.join('\n'), /is 15 A; outlet circuits are usually 20 A/);
  assert.match(warnings.join('\n'), /Smoke detectors are on 2 circuits/);
});
test('an answer in the wrong form is one clear problem', () => {
  assert.match(checkCircuits(FIX, { circuits: [] }).problems[0], /not in the expected form/);
  assert.match(checkCircuits(FIX, null).problems[0], /not in the expected form/);
});
test('long runs are flagged once a scale is known', () => {
  assert.match(checkCircuits(FIX, good(), { maxHopPx: 45 }).warnings.join(), /long run from Outlet R1 to Outlet R2/);
});

test('the drawing has one group and one numbered tag per circuit, and escapes names', () => {
  const svg = drawCircuits({ width: 200, height: 120 }, FIX, good(), { imageHref: 'data:image/png;base64,AAAA' });
  assert.equal(svg.match(/<g class="c /g).length, 3);
  assert.equal(svg.match(/<g class="tag /g).length, 3);
  for (const n of [1, 2, 3]) assert.ok(svg.includes(`>${n}</text>`));
  assert.ok(!svg.includes('NaN'));
  assert.ok(svg.includes('Bedroom &lt;1&gt; outlets') && !svg.includes('Bedroom <1>'));
  assert.equal(svg.match(/class="leg"/g).length, 2);
});
test('with a panel, each home run starts at the end nearest it', () => {
  const svg = drawCircuits({ width: 200, height: 120 }, FIX, good(), { panel: { x: 190, y: 10 } });
  const outlets = svg.split('<g class="c outlets"')[1];
  assert.match(outlets, /<path d="M110 10Q/);   // R3 is nearest the panel, so the run starts there
  assert.ok(svg.includes('>Panel</text>'));
});
test('the answer schema matches what the checker expects', () => {
  const schema = JSON.parse(fs.readFileSync(new URL('./circuits.schema.json', import.meta.url)));
  assert.deepEqual(schema.required.slice().sort(), ['assumptions', 'check', 'circuits', 'questions', 'switches']);
  const walk = s => { if (s && typeof s === 'object') { if (s.type === 'object') assert.equal(s.additionalProperties, false); Object.values(s).forEach(walk); } };
  walk(schema);
  assert.deepEqual(schema.properties.circuits.items.properties.type.enum.slice().sort(), ['appliance', 'bath', 'lights', 'outdoor', 'outlets', 'smoke']);
});
