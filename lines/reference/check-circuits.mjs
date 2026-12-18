// Checks an AI "run the lines" answer before the customer sees it.
//
// Reference code for lines/HANDOFF.md. Run checkCircuits on every answer, the
// first one and every change after it.
//   problems: the answer must not be shown as it is. Send the problems back to the
//             AI once and ask for a corrected whole answer. If it still fails,
//             show the customer what is wrong instead of a drawing.
//   warnings: show them to the customer beside the drawing.
//
// These checks make sure the answer is complete and hangs together. They do not
// check electrical code, and passing them does not make a plan "code compliant".
//
// A fixture is {id, kind, x, y, tags?}: x and y in pixels of the plan image, tags
// such as ['GFCI'] or ['sensor']. The answer's shape is in circuits.schema.json.

export const KIND_NAMES = {
  outlet: 'Outlet', round_light: 'Light', fan: 'Fan', strip_light: 'Strip light',
  wall_light: 'Wall light', smoke: 'Smoke detector', switch: 'Switch', panel: 'Panel',
};

const TYPE_LABELS = {
  outlets: 'an outlet circuit', bath: 'a bathroom circuit', appliance: 'an appliance circuit',
  outdoor: 'an outdoor circuit', lights: 'a lighting circuit', smoke: 'a smoke detector circuit',
};

export const DEFAULT_RULES = {
  // Which kinds of fixture each type of circuit may carry.
  kindsByType: {
    outlets: ['outlet'], bath: ['outlet'], appliance: ['outlet'], outdoor: ['outlet'],
    lights: ['round_light', 'fan', 'strip_light', 'wall_light'],
    smoke: ['smoke'],
  },
  // Kinds that never sit on a circuit's list. Switches go in answer.switches.
  notOnCircuits: ['switch', 'panel'],
  // Kinds a switch may control. One of these with no switch gets a warning,
  // unless it has the tag 'sensor'.
  switchable: ['round_light', 'fan', 'strip_light', 'wall_light'],
  // The rule given to the AI in the test. A house rule, not a code limit.
  maxOutletsPerCircuit: 10,
  // Usual breaker sizes by type. Anything else is a warning, not a problem.
  ampsByType: { outlets: [20], bath: [20], appliance: [20, 30, 40, 50], outdoor: [20], lights: [15, 20], smoke: [15, 20] },
  // Warn when two neighbors on one run are farther apart than this, in pixels.
  // Set it from the plan's scale (say 25 ft). null turns the check off.
  maxHopPx: null,
};

/**
 * @param {{id: string, kind: string, x: number, y: number, tags?: string[]}[]} fixtures
 * @param {any} answer  the AI's answer, already parsed from JSON
 * @param {Partial<typeof DEFAULT_RULES>} [rules]
 * @returns {{problems: string[], warnings: string[]}}
 */
export function checkCircuits(fixtures, answer, rules = {}) {
  const r = { ...DEFAULT_RULES, ...rules };
  const problems = [], warnings = [];
  const byId = new Map();
  for (const f of fixtures) {
    if (byId.has(f.id)) problems.push(`Two fixtures on the plan share the id ${f.id}.`);
    byId.set(f.id, f);
  }
  const name = id => { const f = byId.get(id); return f ? `${KIND_NAMES[f.kind] || f.kind} ${id}` : String(id); };

  const lists = ['circuits', 'switches', 'questions', 'check'];
  if (!answer || typeof answer !== 'object' || lists.some(k => !Array.isArray(answer[k]))) {
    problems.push(`The answer is not in the expected form: it needs the lists ${lists.join(', ')}.`);
    return { problems, warnings };
  }

  const where = new Map(); // fixture id -> circuit numbers it is on
  answer.circuits.forEach((c, i) => {
    const n = i + 1, label = `Circuit ${n}${c && c.name ? ` (${c.name})` : ''}`;
    if (!c || !Array.isArray(c.ids)) { problems.push(`${label} has no list of fixtures.`); return; }
    const kinds = r.kindsByType[c.type];
    if (!kinds) problems.push(`${label} has an unknown type "${c.type}".`);
    if (c.volts !== 120 && c.volts !== 240) problems.push(`${label} is ${c.volts} V; expected 120 or 240.`);
    if (!c.ids.length) problems.push(`${label} has nothing on it.`);
    const seen = new Set();
    for (const id of c.ids) {
      if (seen.has(id)) { problems.push(`${label} lists ${name(id)} twice.`); continue; }
      seen.add(id);
      const f = byId.get(id);
      if (!f) { problems.push(`${label} lists ${id}, which is not on the plan.`); continue; }
      if (r.notOnCircuits.includes(f.kind)) { problems.push(`${label} lists ${name(id)}, which does not belong on a circuit's list.`); continue; }
      if (kinds && !kinds.includes(f.kind)) problems.push(`${label} is ${TYPE_LABELS[c.type] || c.type} but has ${name(id)} on it.`);
      where.set(id, [...(where.get(id) || []), n]);
    }
    const outlets = c.ids.filter(id => byId.get(id)?.kind === 'outlet').length;
    if (outlets > r.maxOutletsPerCircuit) problems.push(`${label} has ${outlets} outlets; the most allowed is ${r.maxOutletsPerCircuit}.`);
    const usual = r.ampsByType[c.type];
    if (usual && !usual.includes(c.amps)) warnings.push(`${label} is ${c.amps} A; ${TYPE_LABELS[c.type].replace(/^an? /, '')}s are usually ${usual.join(' or ')} A.`);
    if (c.volts === 240 && c.ids.length > 1) warnings.push(`${label} is 240 V with ${c.ids.length} things on it; a 240 V circuit usually feeds one appliance.`);
    if (r.maxHopPx) {
      const pts = c.ids.map(id => byId.get(id)).filter(Boolean);
      for (let k = 1; k < pts.length; k++) {
        if (Math.hypot(pts[k].x - pts[k - 1].x, pts[k].y - pts[k - 1].y) > r.maxHopPx) warnings.push(`${label} has a long run from ${name(pts[k - 1].id)} to ${name(pts[k].id)}.`);
      }
    }
  });

  for (const f of fixtures) {
    if (r.notOnCircuits.includes(f.kind)) continue;
    const on = where.get(f.id) || [];
    if (!on.length) problems.push(`${name(f.id)} is on no circuit.`);
    else if (on.length > 1) problems.push(`${name(f.id)} is on circuits ${on.join(' and ')}.`);
  }
  const smoke = [...new Set(fixtures.filter(f => f.kind === 'smoke').flatMap(f => where.get(f.id) || []))];
  if (smoke.length > 1) warnings.push(`Smoke detectors are on ${smoke.length} circuits (${smoke.join(', ')}); the rule puts them on one.`);

  const controlled = new Set(), listed = new Set();
  for (const s of answer.switches) {
    const f = byId.get(s?.id);
    if (!f) { problems.push(`The switches list has ${s?.id}, which is not on the plan.`); continue; }
    if (f.kind !== 'switch') { problems.push(`The switches list has ${name(s.id)}, which is not a switch.`); continue; }
    listed.add(s.id);
    for (const id of Array.isArray(s.controls) ? s.controls : []) {
      const t = byId.get(id);
      if (!t) { problems.push(`${name(s.id)} controls ${id}, which is not on the plan.`); continue; }
      if (!r.switchable.includes(t.kind)) warnings.push(`${name(s.id)} controls ${name(id)}, which is not a light or fan.`);
      controlled.add(id);
    }
  }
  // One line each, not one per fixture: a plan often leaves switches out.
  const idle = fixtures.filter(f => f.kind === 'switch' && !(listed.has(f.id) && answer.switches.some(s => s?.id === f.id && s.controls?.length)));
  if (idle.length) warnings.push(`${count(idle.length, 'switch controls', 'switches control')} nothing: ${idle.map(f => f.id).join(', ')}.`);
  const unswitched = fixtures.filter(f => r.switchable.includes(f.kind) && !controlled.has(f.id) && !(f.tags || []).includes('sensor'));
  if (unswitched.length) warnings.push(`${count(unswitched.length, 'light or fan has', 'lights and fans have')} no switch: ${unswitched.map(f => f.id).join(', ')}.`);
  return { problems, warnings };
}

const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;
